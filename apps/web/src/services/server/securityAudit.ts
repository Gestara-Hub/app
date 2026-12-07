import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserProfile } from "@gestarahub/contracts";
import { recordServerAudit } from "./systemAudit";

/**
 * Evento de seguranca de uma pessoa sem sessao do espaco aberta (07/12/2026):
 * senha trocada pelo link, codigo de recuperacao no login, dispositivo lembrado,
 * convite aceito, e-mail de acesso trocado. Grava na Auditoria de cada espaco
 * em que ela tem acesso ativo, com ela mesma como autora. Modulo so do servidor.
 */
export async function auditForAuthUser(
  admin: SupabaseClient,
  authUserId: string,
  predicate: string,
  options: { organizationId?: string; failed?: boolean } = {},
): Promise<void> {
  let query = admin.from("users").select("id, organization_id, name, profile").eq("auth_user_id", authUserId).eq("status", "active");
  if (options.organizationId) query = query.eq("organization_id", options.organizationId);
  const { data: rows } = await query;
  for (const row of rows ?? []) {
    const name = String(row.name ?? "Usuário");
    const profile = row.profile as UserProfile;
    await recordServerAudit(admin, {
      organizationId: String(row.organization_id),
      actor: { userId: String(row.id), name, profile },
      action: "updated",
      target: { type: "user", id: String(row.id), label: name, profile },
      predicate,
      security: true,
      failed: options.failed === true,
    });
  }
}
