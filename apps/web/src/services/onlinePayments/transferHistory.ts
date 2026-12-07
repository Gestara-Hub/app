import { startOfDayInSpace } from "@gestarahub/core/date";
import { listTransfers, type AsaasTransferResponse } from "@/lib/asaas";
import { logError } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { withdrawalValidationConfigured } from "./gatewayOutflows";
import type { TransferMovement } from "./transferHistoryRules";

/**
 * Saques da conta de recebimento para o Historico e o Extrato (07/12/2026):
 * situacao e comprovante vem do Asaas; quem pediu e a hora, do registro do
 * GestaraHub (`gateway_outflows`, desde 07/12/2026). So no servidor.
 */

/** Ate 500 saques (5 paginas do Asaas): sobra para anos de uso de um espaco. */
const MAX_PAGES = 5;
const PAGE_LIMIT = 100;
/** A lista muda pouco: filtros e paginas seguidos nao voltam ao Asaas. */
const CACHE_MS = 20_000;

const cache = new Map<string, { at: number; transfers: TransferMovement[] }>();

export interface TransferMovementsResult {
  transfers: TransferMovement[];
  /** O Asaas nao respondeu: a lista segue so com os recebimentos. */
  unavailable: boolean;
}

/** Saque esperando o codigo do Asaas (so sem o webhook de validacao). */
export function transferAwaitsConfirmation(t: { status: string; authorized?: boolean }): boolean {
  return t.status === "PENDING" && t.authorized === false && !withdrawalValidationConfigured();
}

/** Saque novo pedido: a proxima leitura vai ao Asaas. Sem id, limpa tudo (testes). */
export function forgetTransferMovements(organizationId?: string): void {
  if (organizationId) cache.delete(organizationId);
  else cache.clear();
}

/** Todos os saques do espaco, mais novo primeiro. Sem conta real, nenhum. */
export async function loadTransferMovements(organizationId: string): Promise<TransferMovementsResult> {
  const cached = cache.get(organizationId);
  if (cached && Date.now() - cached.at < CACHE_MS) return { transfers: cached.transfers, unavailable: false };

  const admin = createSupabaseAdminClient();
  const { data: org } = await admin.from("organizations").select("gateway_api_key").eq("id", organizationId).maybeSingle();
  const apiKey = typeof org?.gateway_api_key === "string" ? org.gateway_api_key : "";
  if (!apiKey || apiKey.startsWith("mock_") || !process.env.ASAAS_API_KEY) return { transfers: [], unavailable: false };

  const raw: AsaasTransferResponse[] = [];
  try {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const res = await listTransfers(apiKey, { offset: page * PAGE_LIMIT, limit: PAGE_LIMIT });
      raw.push(...(res.data ?? []));
      if (!res.hasMore) break;
    }
  } catch (err) {
    logError("[transferHistory] Erro ao listar os saques no Asaas:", err);
    return { transfers: [], unavailable: true };
  }

  // Quem pediu e a hora: o registro feito antes de pedir ao Asaas.
  const requests = new Map<string, { createdAt: string; requestedBy: string | null }>();
  const ids = raw.map((t) => t.id).filter(Boolean);
  if (ids.length) {
    const { data: outflows, error } = await admin
      .from("gateway_outflows")
      .select("gateway_operation_id, created_at, requested_by")
      .eq("organization_id", organizationId)
      .eq("kind", "transfer")
      .in("gateway_operation_id", ids);
    if (error) logError("[transferHistory] Erro ao ler os pedidos de saque:", error);
    for (const o of outflows ?? []) {
      requests.set(String(o.gateway_operation_id), {
        createdAt: String(o.created_at),
        requestedBy: o.requested_by ? String(o.requested_by) : null,
      });
    }
  }
  const userIds = [...new Set([...requests.values()].flatMap((r) => (r.requestedBy ? [r.requestedBy] : [])))];
  const names = new Map<string, string>();
  if (userIds.length) {
    const { data: users } = await admin.from("users").select("id, name").in("id", userIds);
    for (const u of users ?? []) if (u.name) names.set(String(u.id), String(u.name));
  }

  const transfers = raw
    .map<TransferMovement>((t) => {
      const request = requests.get(t.id);
      // O Asaas so manda o dia: meio-dia no fuso do espaco, sem hora na tela.
      const day = String(t.dateCreated).slice(0, 10);
      const noon = new Date(Date.parse(startOfDayInSpace(day)) + 12 * 3_600_000).toISOString();
      return {
        id: t.id,
        eventAt: request?.createdAt ?? noon,
        hasTime: Boolean(request),
        valueCents: Math.round((Number(t.value) || 0) * 100),
        feeCents: Math.round((Number(t.transferFee) || 0) * 100),
        status: t.status,
        needsConfirmation: transferAwaitsConfirmation(t),
        receiptUrl: t.transactionReceiptUrl || undefined,
        requestedByName: request?.requestedBy ? names.get(request.requestedBy) : undefined,
      };
    })
    .sort((a, b) => Date.parse(b.eventAt) - Date.parse(a.eventAt));

  cache.set(organizationId, { at: Date.now(), transfers });
  return { transfers, unavailable: false };
}
