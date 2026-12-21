import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { can, canManageProfile } from "@/lib/permissions";
import { requireTenant } from "../server/tenant";
import type { UserProfile } from "@gestarahub/contracts";

/**
 * Apoio das acoes de usuarios (so servidor): guarda de permissao, hash do token do convite e endereco do app.
 */

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Quem chama precisa estar logado no mesmo espaco (doc 15, fatia 3). Antes
 * estas actions usavam a chave de servico com o espaco vindo do navegador, sem
 * conferir sessao: qualquer um criava ou inativava usuario em qualquer espaco.
 * Gravar pede `users:manage` e so mexe nos perfis que o usuario administra
 * (dono: todos; gerente: atendente e profissional); a pessoa pode mudar o
 * proprio nome e e-mail.
 */
export async function guard(
  organizationId: string,
  opts: { manage?: boolean; targetProfile?: UserProfile; targetUserId?: string } = {},
): Promise<string | null> {
  let ctx;
  try {
    ctx = await requireTenant();
  } catch {
    return "Sua sessão expirou. Entre de novo.";
  }
  if (ctx.organizationId !== organizationId) return "Você não tem permissão para esta ação.";
  if (!opts.manage) return null;
  if (opts.targetUserId && opts.targetUserId === ctx.userId && !opts.targetProfile) return null;
  if (!can(ctx.profile, "users:manage")) return "Você não tem permissão para esta ação.";
  if (opts.targetProfile && !canManageProfile(ctx.profile, opts.targetProfile)) {
    return "Você não tem permissão para gerenciar este perfil.";
  }
  if (opts.targetUserId) {
    const { data } = await createSupabaseAdminClient()
      .from("users")
      .select("profile")
      .eq("id", opts.targetUserId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (data && !canManageProfile(ctx.profile, data.profile as UserProfile) && opts.targetUserId !== ctx.userId) {
      return "Você não tem permissão para gerenciar este perfil.";
    }
  }
  return null;
}

/** Mensagem de quem tenta mudar o proprio perfil ou situacao. */
export const SELF_STATUS_CHANGE_ERROR = "Você não pode inativar o seu acesso nem mudar o seu perfil. Peça a outro proprietário.";
/** Mensagem do ultimo proprietario ativo (mesma da regra da demonstracao, userRules). */
export const LAST_OWNER_ERROR = "Não é possível inativar ou rebaixar o último proprietário ativo.";

/**
 * Regras de userRules (ensureNotSelfPrivilegeChange e ensureNotLastOwner) no
 * banco (21/12/2026): a tela ja travava, mas a acao chamada direto deixava o
 * unico dono se inativar e o espaco ficava sem ninguem para entrar.
 */
export async function statusChangeBlocked(
  organizationId: string,
  current: { id: string; profile: UserProfile; status: string },
  next: { profile?: UserProfile; status?: string },
): Promise<string | null> {
  const changesStatus = next.status !== undefined && next.status !== current.status;
  const changesProfile = next.profile !== undefined && next.profile !== current.profile;
  if (!changesStatus && !changesProfile) return null;
  const ctx = await requireTenant();
  if (ctx.userId === current.id) return SELF_STATUS_CHANGE_ERROR;
  const losesOwner =
    current.profile === "owner" &&
    current.status === "active" &&
    ((changesProfile && next.profile !== "owner") || (changesStatus && next.status !== "active"));
  if (!losesOwner) return null;
  const { count } = await createSupabaseAdminClient()
    .from("users")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("profile", "owner")
    .eq("status", "active")
    .neq("id", current.id);
  return (count ?? 0) === 0 ? LAST_OWNER_ERROR : null;
}

export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export async function resolveAppBaseUrl(): Promise<string> {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }
  const hdrs = await headers();
  const host =
    hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "localhost:3200";
  const proto =
    hdrs.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const PROFILES = new Set<UserProfile>(["owner", "manager", "attendant", "professional"]);

/**
 * Pedido montado a mao (revisao de seguranca de 21/12/2026): nome e e-mail em
 * texto, perfil da lista e instrutor deste espaco. `null` quando esta tudo certo.
 */
export async function invalidUserPayload(
  organizationId: string,
  payload: { name?: unknown; email?: unknown; profile?: unknown; professionalId?: unknown },
  options: { partial: boolean },
): Promise<{ error: string; field?: "email" | "professionalId" } | null> {
  const { name, email, profile, professionalId } = payload ?? {};
  if ((!options.partial || name !== undefined) && (typeof name !== "string" || !name.trim() || name.length > 120)) {
    return { error: "Informe o nome." };
  }
  if (
    (!options.partial || email !== undefined) &&
    (typeof email !== "string" || email.length > 254 || !EMAIL.test(email.trim()))
  ) {
    return { error: "Informe um e-mail válido.", field: "email" };
  }
  if (typeof email === "string") {
    const { disposableEmailError } = await import("@/lib/security/disposable-email");
    const disposable = await disposableEmailError(email);
    if (disposable) return { error: disposable, field: "email" };
  }
  if ((!options.partial || profile !== undefined) && !PROFILES.has(profile as UserProfile)) {
    return { error: "Perfil inválido." };
  }
  if (professionalId !== undefined && professionalId !== null && professionalId !== "") {
    if (typeof professionalId !== "string") return { error: "Instrutor não encontrado.", field: "professionalId" };
    const { data } = await createSupabaseAdminClient()
      .from("professionals")
      .select("id")
      .eq("id", professionalId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (!data) return { error: "Instrutor não encontrado.", field: "professionalId" };
  }
  return null;
}

/** Convites por espaco: 30 por hora (e-mail sai em nome do GestaraHub). */
export async function inviteLimitReached(organizationId: string): Promise<boolean> {
  const { checkRateLimit } = await import("@/lib/security/rate-limit");
  return !(await checkRateLimit({ key: `invite:${organizationId}`, maxRequests: 30, windowSeconds: 3600 }));
}

export const INVITE_LIMIT_ERROR = "Muitos convites em pouco tempo. Tente de novo daqui a uma hora.";
