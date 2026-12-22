"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { validationFailure } from "@/lib/action-errors";
import { requireAdmin } from "@/lib/server/context";
import { AuthAdminUnavailable } from "@/lib/server/auth-admin";
import { finishSpacePurge, purgeSpace, type SpacePurgeResult } from "@/lib/server/space-purge";
import { PrivacyError, blockSpaceForAbuse, scheduleAbusePurge, setGatewayClosure, setSpaceStatus } from "@/lib/server/privacy";
import { UserTwoFactorError, resetUserTwoFactor } from "@/lib/server/user-two-factor";
import { UserAccessEmailError, changeUserAccessEmail } from "@/lib/server/user-access-email";
import { userAccessEmailSchema } from "@/lib/form-schemas";
import { getSpace } from "@/lib/server/spaces";
import type { PlanFormState } from "./plan-actions";

const schema = z.object({
  spaceId: z.string().min(1),
  reason: z.string().trim().min(5, "Diga o motivo (pelo menos 5 letras).").max(300, "Motivo de até 300 caracteres."),
});

async function change(formData: FormData, status: "active" | "inactive"): Promise<PlanFormState> {
  const { admin } = await requireAdmin("lgpd:manage");
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return validationFailure(parsed.error, "Confira os campos.");
  if (!(await getSpace(parsed.data.spaceId))) return { error: "Espaço não encontrado." };
  try {
    await setSpaceStatus({ organizationId: parsed.data.spaceId, status, reason: parsed.data.reason, admin: { id: admin.id, name: admin.name } });
  } catch (error) {
    if (error instanceof PrivacyError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spaces/${parsed.data.spaceId}`);
  revalidatePath("/spaces");
  return { ok: true, message: status === "inactive" ? "Espaço inativado. Ninguém dele entra até reativar." : "Espaço reativado." };
}

export async function inactivateSpaceAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  return change(formData, "inactive");
}

export async function reactivateSpaceAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  return change(formData, "active");
}

const userSchema = schema.extend({ userId: z.string().min(1, "Escolha a pessoa.") });

/** Reinicia o 2FA de uma pessoa do espaco (perdeu o aplicativo e os codigos de recuperacao). So o proprietario. */
export async function resetUserTwoFactorAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const { admin } = await requireAdmin("lgpd:manage");
  const parsed = userSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return validationFailure(parsed.error, "Confira os campos.");
  if (!(await getSpace(parsed.data.spaceId))) return { error: "Espaço não encontrado." };
  try {
    const { name, emailed } = await resetUserTwoFactor({ organizationId: parsed.data.spaceId, userId: parsed.data.userId, reason: parsed.data.reason, admin: { id: admin.id, name: admin.name } });
    revalidatePath(`/spaces/${parsed.data.spaceId}`);
    return { ok: true, message: `Verificação de ${name} reiniciada.${emailed ? " Avisamos a pessoa por e-mail." : " O e-mail de aviso não saiu (sem envio configurado); avise a pessoa."}` };
  } catch (error) {
    if (error instanceof UserTwoFactorError || error instanceof AuthAdminUnavailable) return { error: error.message };
    throw error;
  }
}

/**
 * Troca o e-mail de acesso de uma pessoa do espaco (perdeu o acesso ao e-mail,
 * ex.: o Gmail). So o proprietario, depois de confirmar quem e por fora.
 */
export async function changeUserAccessEmailAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const { admin } = await requireAdmin("lgpd:manage");
  const parsed = userAccessEmailSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return validationFailure(parsed.error, "Confira os campos.");
  if (!(await getSpace(parsed.data.spaceId))) return { error: "Espaço não encontrado." };
  try {
    const { name, emailed } = await changeUserAccessEmail({
      organizationId: parsed.data.spaceId,
      userId: parsed.data.userId,
      newEmail: parsed.data.newEmail,
      reason: parsed.data.reason,
      admin: { id: admin.id, name: admin.name },
    });
    revalidatePath(`/spaces/${parsed.data.spaceId}`);
    return {
      ok: true,
      message: `E-mail de acesso de ${name} trocado.${emailed ? " O e-mail novo recebeu o link para criar a senha." : " O e-mail com o link não saiu (sem envio configurado); avise a pessoa."}`,
    };
  } catch (error) {
    if (error instanceof UserAccessEmailError) return { error: error.message };
    throw error;
  }
}

async function gatewayClosure(formData: FormData, action: "close" | "cancel"): Promise<PlanFormState> {
  const { admin } = await requireAdmin("lgpd:manage");
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return validationFailure(parsed.error, "Confira os campos.");
  if (!(await getSpace(parsed.data.spaceId))) return { error: "Espaço não encontrado." };
  try {
    await setGatewayClosure({ organizationId: parsed.data.spaceId, action, reason: parsed.data.reason, admin: { id: admin.id, name: admin.name } });
  } catch (error) {
    if (error instanceof PrivacyError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spaces/${parsed.data.spaceId}`);
  revalidatePath("/spaces");
  revalidatePath("/");
  return {
    ok: true,
    message: action === "close" ? "Conta marcada como encerrada. A cobrança online do espaço fica desligada." : "Pedido de encerramento cancelado.",
  };
}

/** Marca a conta de recebimento como encerrada (depois de encerrar no painel do Asaas). So o proprietario. */
export async function closeGatewayAccountAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  return gatewayClosure(formData, "close");
}

/** Tira o pedido de encerramento (o dono desistiu pelo suporte ou foi engano). */
export async function cancelGatewayClosureAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  return gatewayClosure(formData, "cancel");
}

function purgeSummary(result: SpacePurgeResult): string {
  const parts = [
    `${result.filesRemoved} ${result.filesRemoved === 1 ? "arquivo apagado" : "arquivos apagados"}`,
    `${result.loginsDeleted} ${result.loginsDeleted === 1 ? "login excluído" : "logins excluídos"}`,
  ];
  if (result.loginsDetached > 0) parts.push(`${result.loginsDetached} ${result.loginsDetached === 1 ? "login segue" : "logins seguem"} em outro espaço`);
  return parts.join(", ");
}

/**
 * "Excluir de vez" (Zona de perigo etapa 4, doc product/24 §8.3): so o
 * proprietario do painel, so espaco com a exclusao agendada ha mais de 30 dias.
 */
export async function purgeSpaceAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const { admin } = await requireAdmin("lgpd:manage");
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return validationFailure(parsed.error, "Confira os campos.");
  const space = await getSpace(parsed.data.spaceId);
  if (!space) return { error: "Espaço não encontrado." };
  let result: SpacePurgeResult;
  try {
    result = await purgeSpace({
      organizationId: parsed.data.spaceId,
      reason: parsed.data.reason,
      admin: { id: admin.id, name: admin.name },
      abuse: Boolean(space.abuse?.due),
    });
  } catch (error) {
    if (error instanceof PrivacyError || error instanceof AuthAdminUnavailable) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spaces/${parsed.data.spaceId}`);
  revalidatePath("/spaces");
  revalidatePath("/");
  if (result.failures.length > 0) {
    return { error: `Dados excluídos, mas faltou apagar ${result.failures.join(" e ")}. Use "Terminar a exclusão".` };
  }
  return { ok: true, message: `Espaço excluído de vez: ${purgeSummary(result)}.` };
}

/**
 * Bloquear por abuso (22/12/2026, migracao 137): inativa com o motivo, tira
 * todos do espaco dos aparelhos, cancela convites e barra o e-mail dessas
 * pessoas no cadastro de espaco novo. So o proprietario do painel.
 */
export async function blockSpaceForAbuseAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const { admin } = await requireAdmin("lgpd:manage");
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return validationFailure(parsed.error, "Confira os campos.");
  if (!(await getSpace(parsed.data.spaceId))) return { error: "Espaço não encontrado." };
  let logins: number;
  try {
    logins = await blockSpaceForAbuse({ organizationId: parsed.data.spaceId, reason: parsed.data.reason, admin: { id: admin.id, name: admin.name } });
  } catch (error) {
    if (error instanceof PrivacyError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spaces/${parsed.data.spaceId}`);
  revalidatePath("/spaces");
  revalidatePath("/security");
  revalidatePath("/");
  return { ok: true, message: `Espaço bloqueado por abuso. ${logins} ${logins === 1 ? "pessoa saiu" : "pessoas saíram"} de todos os aparelhos.` };
}

/** Agenda a exclusao de vez de um espaco bloqueado por abuso (7 dias para guardar a prova). */
export async function scheduleAbusePurgeAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const { admin } = await requireAdmin("lgpd:manage");
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return validationFailure(parsed.error, "Confira os campos.");
  if (!(await getSpace(parsed.data.spaceId))) return { error: "Espaço não encontrado." };
  let after: Date;
  try {
    after = await scheduleAbusePurge({ organizationId: parsed.data.spaceId, reason: parsed.data.reason, admin: { id: admin.id, name: admin.name } });
  } catch (error) {
    if (error instanceof PrivacyError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spaces/${parsed.data.spaceId}`);
  revalidatePath("/");
  const day = after.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return { ok: true, message: `Exclusão agendada. A partir de ${day} aparece "Excluir de vez".` };
}

/** Repete os arquivos e os logins de um espaco ja excluido de vez. */
export async function finishSpacePurgeAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  await requireAdmin("lgpd:manage");
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return validationFailure(parsed.error, "Confira os campos.");
  const space = await getSpace(parsed.data.spaceId);
  if (!space) return { error: "Espaço não encontrado." };
  if (space.status !== "deleted") return { error: "Este espaço não foi excluído de vez." };
  let result: SpacePurgeResult;
  try {
    result = await finishSpacePurge(parsed.data.spaceId);
  } catch (error) {
    if (error instanceof AuthAdminUnavailable) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spaces/${parsed.data.spaceId}`);
  if (result.failures.length > 0) return { error: `Ainda faltou apagar ${result.failures.join(" e ")}. Tente de novo mais tarde.` };
  return { ok: true, message: `Exclusão terminada: ${purgeSummary(result)}.` };
}
