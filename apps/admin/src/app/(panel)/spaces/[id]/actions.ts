"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { validationFailure } from "@/lib/action-errors";
import { recordAudit } from "@/lib/server/audit";
import { resumeSpaceActivation, stopSpaceActivation } from "@/lib/server/activation-emails";
import { requireAdmin } from "@/lib/server/context";
import { addSpaceNote, deleteSpaceNote, getSpace, setSpaceNotePinned } from "@/lib/server/spaces";
import { fillTeamMessagePlaceholders, renderTeamMessageEmail } from "@gestarahub/core/email-layouts";
import { supportLinkUrl } from "@gestarahub/core/support-link";
import { formatProtocol } from "@gestarahub/core/support-protocol";
import { platformTextDef } from "@gestarahub/contracts";
import { teamMessageSchema } from "@/lib/form-schemas";
import { sendEmail } from "@/lib/server/email";
import { getEnv } from "@/lib/server/env";
import { readPlatformTexts } from "@/lib/server/platform-settings";
import { openTeamMessageThread } from "@/lib/server/support";

export interface SpaceFormState {
  ok?: boolean;
  /** Mensagem da equipe: a conversa abriu, mas o e-mail nao saiu (o cliente ve no app). */
  emailed?: boolean;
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

/**
 * Mensagem da equipe (15/12/2026): carta de uma pessoa da equipe ao dono do
 * espaco. Abre uma conversa do suporte (o dono ve e responde em "Fale com a
 * gente") e manda o e-mail da familia 4, com o nome de quem escreveu e o
 * e-mail de suporte como remetente e resposta.
 */
export async function teamMessageAction(_prev: SpaceFormState, formData: FormData): Promise<SpaceFormState> {
  const { admin } = await requireAdmin("support:reply");
  const parsed = teamMessageSchema.safeParse({
    spaceId: formData.get("spaceId"),
    subject: formData.get("subject"),
    body: formData.get("body"),
  });
  if (!parsed.success) return validationFailure(parsed.error, "Confira a mensagem.");
  const space = await getSpace(parsed.data.spaceId);
  if (!space) return { error: "Espaço não encontrado." };
  if (space.status === "deleted" || space.status === "deletion_scheduled") return { error: "Este espaço está sendo excluído." };
  if (!space.ownerUserId || !space.ownerEmail) return { error: "Este espaço não tem dono ativo para receber a mensagem." };

  const ownerName = space.ownerName ?? space.ownerEmail;
  const values = { firstName: ownerName.split(" ")[0] || ownerName, spaceName: space.name };
  const subject = fillTeamMessagePlaceholders(parsed.data.subject, values);
  const body = fillTeamMessagePlaceholders(parsed.data.body, values);

  const thread = await openTeamMessageThread({
    organizationId: space.id,
    userId: space.ownerUserId,
    userName: ownerName,
    userEmail: space.ownerEmail,
    planTier: space.subscription?.tier ?? "free",
    subject,
    body,
    adminId: admin.id,
    adminName: admin.name,
  });

  const protocol = formatProtocol(thread.number);
  const supportUrl = supportLinkUrl(getEnv().WEB_APP_URL);
  const supportEmail =
    (await readPlatformTexts()).find((t) => t.def.key === "contact.support_email")?.value || platformTextDef("contact.support_email").defaultValue;
  const emailed = await sendEmail({
    kind: "team_message",
    organizationId: space.id,
    to: { email: space.ownerEmail, name: ownerName },
    from: { email: supportEmail, name: `${admin.name} · GestaraHub` },
    replyTo: supportEmail,
    subject,
    html: (icon) => renderTeamMessageEmail({ subject, body, senderName: admin.name, protocol, supportUrl, icon }),
    text: [
      body,
      "",
      admin.name,
      "Equipe GestaraHub",
      "",
      `Para responder, é só responder este e-mail ou escrever pelo Fale com a gente: ${supportUrl}`,
      `Protocolo ${protocol}`,
    ].join("\n"),
  });
  await recordAudit({ admin, action: "support.team_message", organizationId: space.id, target: { threadId: thread.id, emailed } });
  revalidatePath(`/spaces/${space.id}`);
  revalidatePath("/support");
  return { ok: true, emailed };
}
