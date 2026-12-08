import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserProfile } from "@gestarahub/contracts";
import { formatCents } from "@gestarahub/core/format";
import { recordServerAudit, userActor } from "../server/systemAudit";

/**
 * Auditoria do dinheiro que sai da conta de recebimento (07/12/2026): saque e
 * estorno pedidos ao parceiro, recusados por ele e codigo de confirmacao
 * errado. Tudo marcado como seguranca. A chave Pix nunca vai inteira (pode ser
 * CPF ou telefone): so o tipo. Modulo so do servidor, sem "use server".
 */

type Ctx = { organizationId: string; userId: string; profile: UserProfile };

export type PixKeyKind = "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP";

const PIX_KEY_LABEL: Record<PixKeyKind, string> = {
  CPF: "CPF",
  CNPJ: "CNPJ",
  EMAIL: "e-mail",
  PHONE: "celular",
  EVP: "aleatória", // "para a chave aleatória" (a frase ja diz "chave")
};

export type TransferAuditEvent =
  | { kind: "requested"; amountCents: number; pixKeyKind: PixKeyKind; transferId: string; needsConfirmation: boolean }
  | { kind: "refused"; amountCents: number; pixKeyKind: PixKeyKind }
  | { kind: "wrong_code"; amountCents: number };

export async function auditTransfer(admin: SupabaseClient, ctx: Ctx, event: TransferAuditEvent): Promise<void> {
  const amount = formatCents(event.amountCents);
  const label = `Saque de ${amount}`;
  const actor = await userActor(admin, ctx);
  if (event.kind === "requested") {
    await recordServerAudit(admin, {
      organizationId: ctx.organizationId,
      actor,
      action: "created",
      target: { type: "withdrawal", id: event.transferId, label },
      predicate: `pediu o saque de ${amount} por Pix para a chave ${PIX_KEY_LABEL[event.pixKeyKind]}${event.needsConfirmation ? " (aguardando a confirmação no parceiro)" : ""}`,
      security: true,
    });
    return;
  }
  await recordServerAudit(admin, {
    organizationId: ctx.organizationId,
    actor,
    action: "created",
    target: { type: "withdrawal", label },
    predicate:
      event.kind === "refused"
        ? `tentou sacar ${amount} por Pix para a chave ${PIX_KEY_LABEL[event.pixKeyKind]}, mas o parceiro recusou`
        : `errou o código de confirmação do saque de ${amount}`,
    security: true,
    failed: true,
  });
}

export type RefundAuditEvent =
  | { kind: "requested"; amountCents: number; chargeId: string; chargeLabel: string; needsConfirmation: boolean }
  | { kind: "refused"; amountCents: number; chargeId: string; chargeLabel: string }
  | { kind: "wrong_code"; amountCents: number; chargeId: string; chargeLabel: string };

export async function auditRefund(admin: SupabaseClient, ctx: Ctx, event: RefundAuditEvent): Promise<void> {
  const amount = formatCents(event.amountCents);
  const predicate =
    event.kind === "requested"
      ? `pediu ao parceiro o estorno de ${amount} de ${event.chargeLabel}${event.needsConfirmation ? " (aguardando a confirmação no parceiro)" : ""}`
      : event.kind === "refused"
        ? `tentou estornar ${amount} de ${event.chargeLabel}, mas o parceiro recusou`
        : `errou o código de confirmação do estorno de ${amount} de ${event.chargeLabel}`;
  await recordServerAudit(admin, {
    organizationId: ctx.organizationId,
    actor: await userActor(admin, ctx),
    action: event.kind === "requested" ? "status_changed" : "updated",
    target: { type: "charge", id: event.chargeId, label: event.chargeLabel },
    predicate,
    security: true,
    failed: event.kind !== "requested",
  });
}
