"use server";

import type { Address } from "@gestarahub/contracts";
import { getCommercialInfo, updateCommercialInfo } from "@/lib/asaas";
import { logError, withErrorScope } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recordServerAudit, userActor } from "../server/systemAudit";
import { requireTenant } from "../server/tenant";
import { clearCommercialInfoExpiration } from "./accountNotices";
import { realSubaccountKey } from "./gatewaySetup";
import { buildCommercialInfoUpdate } from "./subaccountContact";

/**
 * Confirmacao anual dos dados da conta de recebimento (19/12/2026, doc
 * product/19 "Análise da conta no Asaas"): o parceiro pede todo ano e, vencida,
 * o Pix e o link param. O dono confere aqui e confirma, sem entrar no Asaas.
 * Telefone e endereco vem de Configuracoes (como no topo da fatura); o resto
 * fica como foi aberto, e o faturamento mensal pode ser atualizado. So o dono:
 * sao os dados dele no parceiro.
 */

export interface CommercialInfoView {
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  incomeValueCents: number;
}

export type CommercialInfoResult<T> = { ok: true; value: T } | { ok: false; message: string };

async function ownerContext() {
  const ctx = await requireTenant();
  ctx.require("finance:manage");
  if (ctx.profile !== "owner") return { ctx, error: "Só o dono do espaço confirma os dados da conta de recebimento." };
  return { ctx, error: null };
}

async function spaceAccount(organizationId: string) {
  const admin = createSupabaseAdminClient();
  const [{ data: org }, { data: unit }] = await Promise.all([
    admin.from("organizations").select("gateway_api_key").eq("id", organizationId).maybeSingle(),
    admin
      .from("units")
      .select("phone, address")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);
  return {
    admin,
    apiKey: realSubaccountKey(org?.gateway_api_key),
    contact: {
      phone: (unit?.phone as string | null | undefined) ?? undefined,
      address: (unit?.address as Partial<Address> | null | undefined) ?? undefined,
    },
  };
}

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

/** O que o parceiro tem hoje, com o telefone e o endereco que vao junto (os de Configuracoes). */
export async function loadCommercialInfoAction(): Promise<CommercialInfoResult<CommercialInfoView>> {
  return withErrorScope(async () => {
    const { ctx, error } = await ownerContext();
    if (error) return { ok: false, message: error };
    const { apiKey, contact } = await spaceAccount(ctx.organizationId);
    if (!apiKey) return { ok: false, message: "Ative a conta de recebimento antes." };
    try {
      const current = await getCommercialInfo(apiKey);
      const { payload } = buildCommercialInfoUpdate(current, contact);
      const address = [text(payload.address), text(payload.addressNumber), text(payload.complement), text(payload.province)]
        .filter(Boolean)
        .join(", ");
      return {
        ok: true,
        value: {
          name: text(current.companyName) ?? text(current.name) ?? "",
          email: text(payload.email),
          phone: text(payload.mobilePhone) ?? text(payload.phone),
          ...(address ? { address } : {}),
          incomeValueCents: Math.round((Number(current.incomeValue) || 0) * 100),
        },
      };
    } catch (err) {
      logError("[commercialInfo] Dados da conta de recebimento não lidos no parceiro:", err);
      return { ok: false, message: "Não foi possível ler os dados no parceiro agora. Tente de novo em instantes." };
    }
  });
}

/** Confirma os dados no parceiro. "pending": o parceiro vai conferir o que mudou. */
export async function confirmCommercialInfoAction(input: {
  incomeValueCents: number;
}): Promise<CommercialInfoResult<"confirmed" | "pending">> {
  return withErrorScope(async () => {
    const { ctx, error } = await ownerContext();
    if (error) return { ok: false, message: error };
    const income = Number(input?.incomeValueCents);
    if (!Number.isInteger(income) || income < 100) return { ok: false, message: "Informe o faturamento mensal aproximado." };
    const { admin, apiKey, contact } = await spaceAccount(ctx.organizationId);
    if (!apiKey) return { ok: false, message: "Ative a conta de recebimento antes." };

    let saved: Record<string, unknown>;
    try {
      const current = await getCommercialInfo(apiKey);
      // O parceiro pede tudo de novo: o que falta no envio vira vazio.
      const { payload } = buildCommercialInfoUpdate(current, contact);
      saved = await updateCommercialInfo(apiKey, { ...payload, incomeValue: income / 100 });
    } catch (err) {
      logError("[commercialInfo] Dados da conta de recebimento não confirmados no parceiro:", err);
      return { ok: false, message: "Não foi possível confirmar no parceiro agora. Tente de novo em instantes." };
    }
    const status = String(saved.status ?? "");
    if (status === "DENIED") {
      return { ok: false, message: String(saved.denialReason ?? "O parceiro de pagamentos recusou os dados. Fale com a gente.") };
    }
    const expiration = saved.commercialInfoExpiration as { isExpired?: boolean } | undefined;
    if (expiration?.isExpired !== true) await clearCommercialInfoExpiration(admin, ctx.organizationId);
    await recordServerAudit(admin, {
      organizationId: ctx.organizationId,
      actor: await userActor(admin, ctx),
      action: "updated",
      target: { type: "settings", id: ctx.organizationId, label: "Recebimentos online" },
      predicate: "confirmou os dados da conta de recebimento no parceiro",
      security: true,
    });
    return { ok: true, value: status === "PENDING" || status === "AWAITING_ACTION_AUTHORIZATION" ? "pending" : "confirmed" };
  });
}
