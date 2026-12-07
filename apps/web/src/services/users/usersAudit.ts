import type { AuditAction, AuditChange, UserProfile } from "@gestarahub/contracts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/log";
import { recordServerAudit, userActor } from "../server/systemAudit";
import { requireTenant } from "../server/tenant";

/**
 * Auditoria dos usuarios do espaco gravada NO SERVIDOR (07/12/2026): na conta
 * real, editar, inativar, reenviar convite e criar usuario nao registravam nada
 * (so a demonstracao registrava, no navegador). Quem age vem da sessao.
 * Modulo so do servidor, sem "use server".
 */
export async function auditUserAction(input: {
  action: AuditAction;
  user: { id: string; name: string; profile: UserProfile };
  predicate: string;
  changes?: AuditChange[];
}): Promise<void> {
  try {
    const ctx = await requireTenant();
    const admin = createSupabaseAdminClient();
    await recordServerAudit(admin, {
      organizationId: ctx.organizationId,
      actor: await userActor(admin, ctx),
      action: input.action,
      target: { type: "user", id: input.user.id, label: input.user.name, profile: input.user.profile },
      predicate: input.predicate,
      changes: input.changes,
      security: true,
    });
  } catch (err) {
    // Auditoria nunca derruba a operacao (systemAudit.ts).
    logError("[usersAudit] Auditoria do usuário não gravada:", err);
  }
}
