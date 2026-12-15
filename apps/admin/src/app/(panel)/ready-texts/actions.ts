"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { validationFailure } from "@/lib/action-errors";
import { macroSchema } from "@/lib/form-schemas";
import { recordAudit } from "@/lib/server/audit";
import { requireAdmin } from "@/lib/server/context";
import { deleteMacro, duplicateMacro, getMacro, saveMacro } from "@/lib/server/support";

/** Textos prontos (15/12/2026): os da equipe criam, editam e excluem; os padrao so duplicam. */
export interface ReadyTextFormState {
  ok?: boolean;
  error?: string;
  /** Campo a que o erro pertence (aparece abaixo dele, com foco). */
  field?: string;
}

function revalidate(): void {
  revalidatePath("/ready-texts");
  revalidatePath("/support", "layout");
  revalidatePath("/spaces", "layout");
}

export async function saveReadyTextAction(_prev: ReadyTextFormState, formData: FormData): Promise<ReadyTextFormState> {
  const { admin } = await requireAdmin("support:reply");
  const parsed = macroSchema.safeParse({
    id: formData.get("id") || undefined,
    kind: formData.get("kind"),
    title: formData.get("title"),
    subject: formData.get("subject") || undefined,
    body: formData.get("body"),
  });
  if (!parsed.success) return validationFailure(parsed.error, "Confira os campos.");
  if (parsed.data.id) {
    const current = await getMacro(parsed.data.id);
    if (!current) return { error: "Texto não encontrado." };
    if (current.isDefault) return { error: "Texto padrão não pode ser editado. Use Duplicar para ter uma cópia sua." };
  }
  const saved = await saveMacro({ ...parsed.data, adminId: admin.id });
  if (!saved) return { error: "Texto padrão não pode ser editado. Use Duplicar para ter uma cópia sua." };
  await recordAudit({
    admin,
    action: parsed.data.id ? "support.macro_update" : "support.macro_create",
    target: { title: parsed.data.title, kind: parsed.data.kind },
  });
  revalidate();
  return { ok: true };
}

export async function duplicateReadyTextAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("support:reply");
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const copy = await duplicateMacro(id.data, admin.id);
  if (!copy) return;
  await recordAudit({ admin, action: "support.macro_duplicate", target: { from: id.data, id: copy.id, title: copy.title, kind: copy.kind } });
  revalidate();
}

export async function deleteReadyTextAction(formData: FormData): Promise<void> {
  const { admin } = await requireAdmin("support:reply");
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const removed = await deleteMacro(id.data);
  if (!removed) return;
  await recordAudit({ admin, action: "support.macro_delete", target: { id: id.data, title: removed.title, kind: removed.kind } });
  revalidate();
}
