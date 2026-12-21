import { randomUUID } from "node:crypto";
import type { AuditAction, AuditEntityType } from "@gestarahub/contracts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/log";
import type { TenantContext } from "../server/tenant";
import type { RecordAuditInput } from "./auditLogService";

/**
 * Escrita de um evento de auditoria em nome de quem esta na sessao. Fica fora
 * do arquivo "use server": so o servidor chama (o navegador passa por
 * `recordAuditLogInDb`, que nao deixa marcar evento de seguranca).
 */

const MAX_TEXT = 500;
const MAX_CHANGES = 50;
const MAX_CHANGE_TEXT = 200;

const ACTIONS = new Set<AuditAction>([
  "created",
  "updated",
  "deleted",
  "cancelled",
  "rescheduled",
  "status_changed",
  "activated",
  "inactivated",
]);

// Mesma lista de AuditEntityType (contrato): o objeto obriga a cobrir todos.
const ENTITY_TYPES: Record<AuditEntityType, true> = {
  appointment: true,
  client: true,
  service: true,
  category: true,
  role: true,
  professional: true,
  user: true,
  settings: true,
  plan: true,
  lesson_package: true,
  charge: true,
  class_group: true,
  schedule_exception: true,
  enrollment: true,
  event: true,
  event_registration: true,
  assessment: true,
  measurement: true,
  certificate: true,
  financial_entry: true,
  financial_category: true,
  teacher_payout: true,
  teacher_pay_rule: true,
  online_payment: true,
  withdrawal: true,
  subscription: true,
  communication_session: true,
  message_template: true,
  message_log: true,
};

const PROFILES = new Set(["owner", "manager", "attendant", "professional"]);

function text(value: unknown, max = MAX_TEXT): string | undefined {
  return typeof value === "string" ? value.slice(0, max) : undefined;
}

function changesOf(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) return null;
  const list = value.slice(0, MAX_CHANGES).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const c = item as Record<string, unknown>;
    return [
      {
        field: text(c.field, 60) ?? "",
        label: text(c.label, 80) ?? "",
        before: text(c.before, MAX_CHANGE_TEXT) ?? "",
        after: text(c.after, MAX_CHANGE_TEXT) ?? "",
      },
    ];
  });
  return list.length > 0 ? list : null;
}

export async function writeAuditLog(
  ctx: Pick<TenantContext, "organizationId" | "userId" | "profile">,
  input: RecordAuditInput & { unitId?: string },
  options: { allowSecurity: boolean },
): Promise<void> {
  const action = input?.action;
  const target = (input?.target ?? {}) as RecordAuditInput["target"];
  if (!ACTIONS.has(action) || typeof target.type !== "string" || !(target.type in ENTITY_TYPES)) return;
  const admin = createSupabaseAdminClient();
  const unitId = text(input.unitId, 100);
  const [{ data: user }, { data: unit }] = await Promise.all([
    admin.from("users").select("name").eq("id", ctx.userId).eq("organization_id", ctx.organizationId).maybeSingle(),
    unitId
      ? admin.from("units").select("id").eq("id", unitId).eq("organization_id", ctx.organizationId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const name = String(user?.name ?? "Usuário");
  const targetId = text(target.id, 100);
  const targetProfile = typeof target.profile === "string" && PROFILES.has(target.profile) ? target.profile : undefined;
  const { error } = await admin.from("audit_logs").insert({
    id: randomUUID(),
    organization_id: ctx.organizationId,
    unit_id: unit?.id ?? null,
    timestamp: new Date().toISOString(),
    actor: { userId: ctx.userId, name, profile: ctx.profile },
    action,
    target: {
      type: target.type,
      ...(targetId ? { id: targetId } : {}),
      label: text(target.label) ?? "",
      ...(targetProfile ? { profile: targetProfile } : {}),
    },
    summary: `${name} ${text(input.predicate) ?? ""}`.trim(),
    changes: changesOf(input.changes),
    security: options.allowSecurity && input.security === true,
  });
  if (error) logError("[auditLogWriter] Erro ao gravar audit log:", error.message);
}

/** Evento gravado por uma acao do servidor (pode marcar seguranca). Nunca derruba a operacao. */
export async function recordServerAuditLog(input: RecordAuditInput & { unitId?: string }): Promise<void> {
  try {
    const { requireTenant } = await import("../server/tenant");
    await writeAuditLog(await requireTenant(), input, { allowSecurity: true });
  } catch (err) {
    logError("[auditLogWriter] Erro ao gravar audit log do servidor:", err);
  }
}
