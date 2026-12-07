import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError, logWarn } from "@/lib/log";
import { safeEqual } from "@/lib/security/webhook-signature";
import { validateOutflow } from "@/services/onlinePayments/gatewayOutflows";
import { parseValidationRequest } from "@/services/onlinePayments/withdrawalValidationRules";

/**
 * Webhook de validacao de saque do Asaas (07/12/2026, doc technical/25 §9).
 * Configurado na conta principal (Integracoes > Mecanismos de seguranca), vale
 * para toda saida pedida pela API das subcontas: o Asaas pergunta uns 5 s depois
 * do pedido e so executa com {"status":"APPROVED"}, sem o codigo por SMS.
 * Recusa, resposta invalida ou tres falhas cancelam a operacao.
 *
 * Sem o token configurado, nunca aprova (503 conta como falha no Asaas).
 */
export async function POST(req: Request) {
  const token = process.env.ASAAS_WITHDRAWAL_VALIDATION_TOKEN?.trim();
  if (!token) {
    logError("[Validação de saque] ASAAS_WITHDRAWAL_VALIDATION_TOKEN não configurada; recusando.");
    return NextResponse.json({ error: "Validação não configurada." }, { status: 503 });
  }
  if (!safeEqual(req.headers.get("asaas-access-token"), token)) {
    logWarn("[Validação de saque] Token ausente ou inválido.");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ status: "REFUSED", refuseReason: "Corpo inválido." });
  }
  const request = parseValidationRequest(body);
  if (!request) return NextResponse.json({ status: "REFUSED", refuseReason: "Corpo inválido." });

  try {
    const decision = await validateOutflow(createSupabaseAdminClient(), request);
    return NextResponse.json(decision);
  } catch (err) {
    // Falha nossa (banco fora): 500 faz o Asaas tentar de novo, ate 3 vezes.
    logError("[Validação de saque] Falha ao validar:", err);
    return NextResponse.json({ error: "Falha ao validar." }, { status: 500 });
  }
}
