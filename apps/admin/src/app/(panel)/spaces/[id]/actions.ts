"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { validationFailure } from "@/lib/action-errors";
import { recordAudit } from "@/lib/server/audit";
import { resumeSpaceActivation, stopSpaceActivation } from "@/lib/server/activation-emails";
import { requireAdmin } from "@/lib/server/context";
import { addSpaceNote, deleteSpaceNote, getSpace, setSpaceNotePinned } from "@/lib/server/spaces";
import { teamMessageSchema } from "@/lib/form-schemas";
import { listTeamMessageRecipients, sendTeamMessage } from "@/lib/server/team-message";

export interface SpaceFormState {
  ok?: boolean;
  /** Mensagem da equipe: quantas pessoas, e de quem o e-mail nao saiu (a conversa abriu: ve no app). */
  sent?: number;
  notEmailed?: string[];
  error?: string;
  /** Campo a que o erro pertence (aparece abaixo dele, com foco). */
  field?: string;
}

const body = z.string().trim().min(1, "Escreva a anotação.").max(2000, "Use no máximo 2000 caracteres.");

export async function addNoteAction(_prev: SpaceFormState, formData: FormData): Promise<SpaceFormState> {
  const { admin } = await requireAdmin("spaces:annotate");
  const parsed = z.object({ spaceId: z.string().min(1), body }).safeParse({ spaceId: formData.get("spaceId"), body: formData.get("body") });
  if (!parsed.success) return validationFailure(parsed.error, "Confira a anotação.");
  const space = await getSpace(parsed.data.spaceId);
  if (!space) return { error: "Espaço não encontrado." };
  await addSpaceNote({ organizationId: space.id, adminId: admin.id, adminName: admin.name, body: parsed.data.body });
  await recordAudit({ admin, action: "space.note_add", organizationId: space.id });
  revalidatePath(`/spaces/${space.id}`);
  return { ok: true };
}

export async function pinNoteAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("spaces:annotate");
  const parsed = z.object({ id: z.string().uuid(), spaceId: z.string().min(1), pinned: z.enum(["0", "1"]) }).safeParse({
    id: formData.get("id"),
    spaceId: formData.get("spaceId"),
    pinned: formData.get("pinned"),
  });
  if (!parsed.success) return;
  await setSpaceNotePinned(parsed.data.id, parsed.data.pinned === "1");
  await recordAudit({ admin, action: "space.note_pin", organizationId: parsed.data.spaceId });
  revalidatePath(`/spaces/${parsed.data.spaceId}`);
}

export async function deleteNoteAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("spaces:annotate");
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const removed = await deleteSpaceNote(id.data);
  if (!removed) return;
  await recordAudit({ admin, action: "space.note_delete", organizationId: removed.organizationId });
  revalidatePath(`/spaces/${removed.organizationId}`);
}

/** "Parar automáticos" ou voltar a permitir, só neste espaço (doc product/33). */
export async function setSpaceActivationAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("support:reply");
  const spaceId = z.string().min(1).max(64).safeParse(formData.get("spaceId"));
  if (!spaceId.success) return;
  const space = await getSpace(spaceId.data);
  if (!space) return;
  const stop = formData.get("stop") === "1";
  if (stop) await stopSpaceActivation(space.id, admin.name);
  else if (!(await resumeSpaceActivation(space.id))) return;
  await recordAudit({ admin, action: stop ? "space.activation_stop" : "space.activation_resume", organizationId: space.id });
  revalidatePath(`/spaces/${space.id}`);
}

/** Mensagem da equipe ao dono e aos gerentes marcados (doc technical/26 §23). */
export async function teamMessageAction(_prev: SpaceFormState, formData: FormData): Promise<SpaceFormState> {
  const { admin } = await requireAdmin("support:reply");
  const parsed = teamMessageSchema.safeParse({
    spaceId: formData.get("spaceId"),
    userIds: formData.getAll("userIds"),
    subject: formData.get("subject"),
    body: formData.get("body"),
  });
  if (!parsed.success) return validationFailure(parsed.error, "Confira a mensagem.");
  const space = await getSpace(parsed.data.spaceId);
  if (!space) return { error: "Espaço não encontrado." };
  if (space.status === "deleted" || space.status === "deletion_scheduled") return { error: "Este espaço está sendo excluído." };
  if (!space.ownerUserId || !space.ownerEmail) return { error: "Este espaço não tem dono ativo para receber a mensagem." };
  // A tela manda so os ids: nome e e-mail saem do banco, e so de quem pode receber.
  const chosen = new Set(parsed.data.userIds);
  const recipients = (await listTeamMessageRecipients(space.id, space.ownerUserId)).filter((r) => chosen.has(r.userId));
  if (recipients.length !== chosen.size) return { error: "Alguém da lista não pode mais receber. Recarregue a página.", field: "userIds" };

  const results = await sendTeamMessage({
    space: { id: space.id, name: space.name, planTier: space.subscription?.tier ?? "free" },
    recipients,
    subject: parsed.data.subject,
    body: parsed.data.body,
    admin: { id: admin.id, name: admin.name },
  });
  for (const { recipient, threadId, emailed } of results) {
    await recordAudit({
      admin,
      action: "support.team_message",
      organizationId: space.id,
      target: { threadId, userId: recipient.userId, profile: recipient.profile, emailed },
    });
  }
  revalidatePath(`/spaces/${space.id}`);
  revalidatePath("/support");
  return { ok: true, sent: results.length, notEmailed: results.filter((r) => !r.emailed).map((r) => r.recipient.name) };
}
