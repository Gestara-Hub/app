"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { afterResponse } from "@/lib/after-response";
import { isApiError, type OnlinePaymentSettings } from "@gestarahub/contracts";
import { getCurrentUser } from "@/features/auth/get-current-user";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ensureSubaccountWebhook, refreshGatewayIfNeeded, syncGatewayFees } from "./gateway";
import { createSubAccount, findSubAccountsByEmail } from "@/lib/asaas";
import { requireSameOrganization } from "../server/tenant";
import { recordServerAudit, userActor } from "../server/systemAudit";
import { brazilNationalDigits } from "@gestarahub/core/phone";
import { CURRENT_SUBACCOUNT_TERMS_VERSION } from "@gestarahub/contracts";
import { logError, logWarn, reportError, withErrorScope } from "@/lib/log";
import { isOpeningStatus, openingMark, subaccountClaimState } from "./subaccountClaim";
import { NEW_ACCOUNTS_PAUSED_MESSAGE, newSubaccountsEnabled } from "./newAccountsSwitch";

/**
 * Subconta do espaco no parceiro: abertura, status e configuracao de Recebimentos online.
 */

export interface SetupSubaccountInput {
  organizationId: string;
  name: string;
  email: string;
  cpfCnpj: string;
  /** Obrigatoria para CPF (AAAA-MM-DD). */
  birthDate?: string;
  /** So para CNPJ. */
  companyType?: "MEI" | "LIMITED" | "INDIVIDUAL" | "ASSOCIATION";
  mobilePhone?: string;
  /** Renda ou faturamento mensal, em reais. */
  incomeValue?: number;
  address?: string;
  addressNumber?: string;
  complement?: string;
  /** Bairro. */
  province?: string;
  postalCode?: string;
}

/**
 * Campos que o Asaas exige para criar a subconta (POST /v3/accounts). Confere
 * antes de chamar, para responder em portugues e sem gastar a chamada.
 */
function missingSubaccountField(input: SetupSubaccountInput, isCnpj: boolean): string | null {
  if (!isCnpj && !/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate ?? "")) return "Informe a data de nascimento.";
  if (!brazilNationalDigits(input.mobilePhone)) return "Informe um celular do Brasil com DDD.";
  if (!input.incomeValue || input.incomeValue <= 0) return "Informe a renda ou o faturamento mensal.";
  if ((input.postalCode ?? "").replace(/\D/g, "").length !== 8) return "Informe o CEP.";
  if (!input.address?.trim()) return "Informe a rua do endereço.";
  if (!input.addressNumber?.trim()) return "Informe o número do endereço.";
  if (!input.province?.trim()) return "Informe o bairro do endereço.";
  return null;
}

/** Campo do formulario a que o erro se refere (a tela foca e mostra a mensagem nele). */
export type SetupSubaccountField = "email" | "cpfCnpj" | "mobilePhone" | "birthDate" | "incomeValueCents" | "address.postalCode";

export interface SetupSubaccountResult {
  success: boolean;
  /** Com `error`: o campo do formulario a conferir, quando o erro fala de um. */
  field?: SetupSubaccountField;
  accountId?: string;
  walletId?: string;
  status?: string;
  error?: string;
}

/**
 * Server Action para ativar a subconta de recebimentos da academia no gateway.
 * Cria a conta filha no Asaas com split automático para a Master Account.
 */
export async function setupSubaccountAction(
  input: SetupSubaccountInput,
): Promise<SetupSubaccountResult> {
  return withErrorScope(async () => {
    const ctx = await requireSameOrganization(input.organizationId, { profiles: ["owner"] });
    const adminClient = createSupabaseAdminClient();
    // Marca de abertura gravada neste pedido; soltada se o Asaas recusar (07/12/2026).
    let claim: { mark: string; previousStatus: string | null } | null = null;

    try {
      const cleanCpfCnpj = input.cpfCnpj.replace(/\D/g, "");
      const isCnpj = cleanCpfCnpj.length > 11;
      // Tipo de empresa so vale para CNPJ.
      const companyType = isCnpj ? input.companyType || "LIMITED" : undefined;
      const missing = missingSubaccountField(input, isCnpj);
      if (missing) return { success: false, error: missing };

      // Novas contas pausadas pela plataforma (07/12/2026), ate o BaaS do Asaas.
      if (!(await newSubaccountsEnabled())) {
        return { success: false, error: NEW_ACCOUNTS_PAUSED_MESSAGE };
      }

      // Uma subconta por espaco: cada uma custa R$ 12,90 a conta principal.
      const claimed = await claimSubaccountOpening(adminClient, input);
      if (!claimed.ok) return claimed.result;
      claim = claimed.claim;

      let accountId = "";
      let walletId = "";
      let apiKey = "";

      if (process.env.ASAAS_API_KEY) {
        const res = await createSubAccount({
          name: input.name,
          email: input.email,
          cpfCnpj: cleanCpfCnpj,
          companyType,
          birthDate: isCnpj ? undefined : input.birthDate,
          mobilePhone: brazilNationalDigits(input.mobilePhone),
          incomeValue: input.incomeValue,
          address: input.address?.trim(),
          addressNumber: input.addressNumber?.trim(),
          complement: input.complement?.trim() || undefined,
          province: input.province?.trim(),
          postalCode: input.postalCode?.replace(/\D/g, ""),
        });

        accountId = res.id;
        walletId = res.walletId;
        apiKey = res.apiKey ?? res.accessToken?.apiKey ?? "";
        if (!apiKey) {
          logError("[setupSubaccountAction] Subconta criada sem chave de API na resposta:", accountId);
        }
      } else {
        // Mock mode fallback
        accountId = `mock_acc_${Date.now()}`;
        walletId = `mock_wallet_${Date.now()}`;
        apiKey = `mock_key_${Date.now()}`;
      }

      // 1. Atualiza as colunas de gateway da organização
      const { error: orgError } = await adminClient
        .from("organizations")
        .update({
          gateway_provider: "asaas",
          gateway_account_id: accountId,
          gateway_wallet_id: walletId,
          gateway_api_key: apiKey,
          gateway_status: "approved",
        })
        .eq("id", input.organizationId);

      if (orgError) {
        logError(
          "[setupSubaccountAction] Erro ao gravar subconta na organização:",
          orgError,
        );
        return {
          success: false,
          error: "Erro ao salvar os dados da subconta no banco de dados.",
        };
      }

      // 2. Atualiza settings.onlinePayments da organização
      const { data: orgData } = await adminClient
        .from("organizations")
        .select("settings")
        .eq("id", input.organizationId)
        .maybeSingle();

      const currentSettings = (orgData?.settings as Record<string, unknown>) || {};
      const currentOnline =
        (currentSettings.onlinePayments as Record<string, unknown>) || {};

      await adminClient
        .from("organizations")
        .update({
          settings: {
            ...currentSettings,
            onlinePayments: {
              ...currentOnline,
              enabled: true,
              gatewayProvider: "asaas",
              gatewayAccountId: accountId,
              gatewayWalletId: walletId,
              gatewayStatus: "approved",
              termsAcceptedAt: new Date().toISOString(),
              termsVersion: CURRENT_SUBACCOUNT_TERMS_VERSION,
              // Chave nova: a situacao da anterior nao vale mais (27/11/2026).
              apiKeyStatus: { state: "valid", lastKeepAliveAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
            },
          },
        })
        .eq("id", input.organizationId);

      // 3. Subconta aprovada: tarifas dela e webhook de baixa automatica (doc 19, secao 4).
      //    Falha aqui nao desfaz a ativacao: as tarifas voltam a ser buscadas no uso
      //    e o webhook e recadastrado quando a URL estiver configurada.
      //    Depois da resposta e ao mesmo tempo (19/11/2026: a tela esperava 4 a 6
      //    chamadas ao Asaas em fila); o primeiro Pix cria a chave se faltar.
      if (process.env.ASAAS_API_KEY) {
        const organizationId = input.organizationId;
        await afterResponse("Ajustes da subconta depois da ativação", async () => {
          const results = await Promise.allSettled([
            syncGatewayFees(organizationId),
            ensureSubaccountWebhook(organizationId),
            // Sem a chave Pix aqui (25/11/2026): conta recem-criada esta pendente no
            // Asaas, que recusa a chave ("ainda nao esta totalmente aprovada"). Ela e
            // criada quando chega a aprovacao (accountStatus.saveAccountStatus).
          ]);
          for (const r of results) {
            if (r.status === "rejected") logWarn("[setupSubaccountAction] Ajuste da subconta depois da ativação falhou:", r.reason);
          }
        });
      }

      // 4. Registra auditoria jurídica de consentimento (LGPD, Marco Civil, Bacen)
      try {
        const headerList = await headers();
        const rawIp =
          headerList.get("x-forwarded-for") ||
          headerList.get("x-real-ip") ||
          "127.0.0.1";
        const ipAddress = rawIp.split(",")[0].trim();
        const userAgent = headerList.get("user-agent") || "unknown";
        const currentUser = await getCurrentUser();

        if (currentUser?.id) {
          await adminClient.from("legal_consents").insert({
            organization_id: input.organizationId,
            user_id: currentUser.id,
            consent_type: "subaccount_brokerage",
            terms_version: CURRENT_SUBACCOUNT_TERMS_VERSION,
            ip_address: ipAddress,
            user_agent: userAgent,
            metadata: {
              accountId,
              walletId,
              companyType,
              titularName: input.name,
              financeEmail: input.email,
              cpfCnpjMasked:
                cleanCpfCnpj.length === 11
                  ? `***.${cleanCpfCnpj.slice(3, 6)}.${cleanCpfCnpj.slice(6, 9)}-**`
                  : `**.***.${cleanCpfCnpj.slice(5, 8)}/${cleanCpfCnpj.slice(8, 12)}-**`,
            },
          });
        }
      } catch (consentErr) {
        logError(
          "[setupSubaccountAction] Erro ao registrar consentimento legal:",
          consentErr,
        );
      }

      // Auditoria (07/12/2026): conta de recebimento aberta no parceiro (sem documento nem chave).
      await recordServerAudit(adminClient, {
        organizationId: input.organizationId,
        actor: await userActor(adminClient, ctx),
        action: "created",
        target: { type: "settings", id: input.organizationId, label: "Recebimentos online" },
        predicate: `abriu a conta de recebimento no parceiro de pagamentos (${companyType ? "empresa" : "pessoa física"}), aceitou os termos e ligou os recebimentos online`,
        security: true,
      });

      return {
        success: true,
        accountId,
        walletId,
        status: "approved",
      };
    } catch (err: unknown) {
      // A frase do parceiro fica so no registro de erros: para a tela vai uma mensagem
      // neutra, que nao confirma se um e-mail ou documento ja tem conta (01/11/2026).
      logError("[setupSubaccountAction] Erro:", err);
      // Conta aberta sem a resposta (demora ou nova tentativa depois dela): a chave
      // se perdeu e outra tentativa so acusaria o e-mail. A equipe conclui.
      if (process.env.ASAAS_API_KEY && (isTimeout(err) || (await openedWithoutKey(input.email, input.cpfCnpj)))) {
        await reportError("subaccount.opened-without-key", err, {
          source: "server",
          organizationId: input.organizationId,
          context: { timeout: isTimeout(err) },
        });
        return { success: false, error: OPENED_WITHOUT_KEY };
      }
      // O Asaas recusou (dados, e-mail em uso): nada foi aberto, solta a marca.
      if (claim) await releaseSubaccountOpening(adminClient, input.organizationId, claim);
      return { success: false, ...safeActivationError(err) };
    }
  });
}

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

const ALREADY_HAS_ACCOUNT = "Este espaço já tem conta de recebimento.";
const OPENING_IN_PROGRESS = "A ativação já está em andamento. Aguarde alguns instantes e recarregue a tela.";

/**
 * Marca a abertura da subconta no banco antes de chamar o Asaas (update
 * condicional: so grava se o espaco segue sem subconta e com o status lido).
 * Dois pedidos ao mesmo tempo: so um passa. Regra em `subaccountClaim.ts`.
 */
async function claimSubaccountOpening(
  adminClient: AdminClient,
  input: SetupSubaccountInput,
): Promise<
  | { ok: true; claim: { mark: string; previousStatus: string | null } }
  | { ok: false; result: SetupSubaccountResult }
> {
  const fail = (error: string) => ({ ok: false as const, result: { success: false, error } });
  const { data: row, error } = await adminClient
    .from("organizations")
    .select("gateway_account_id, gateway_status")
    .eq("id", input.organizationId)
    .maybeSingle();
  if (error || !row) {
    logError("[setupSubaccountAction] Erro ao ler a subconta do espaço:", error);
    return fail("Não foi possível ativar a conta agora. Tente de novo em instantes.");
  }

  const now = new Date();
  const state = subaccountClaimState(row, now);
  if (state.kind === "has-account") return fail(ALREADY_HAS_ACCOUNT);
  if (state.kind === "opening") return fail(OPENING_IN_PROGRESS);
  // Tentativa anterior morreu no meio: se a conta chegou a abrir, a equipe conclui.
  if (state.kind === "stale" && process.env.ASAAS_API_KEY && (await openedWithoutKey(input.email, input.cpfCnpj))) {
    await reportError("subaccount.opened-without-key", new Error("Abertura anterior sem resposta"), {
      source: "server",
      organizationId: input.organizationId,
      context: { staleOpening: true },
    });
    return fail(OPENED_WITHOUT_KEY);
  }

  const mark = openingMark(now);
  const update = adminClient
    .from("organizations")
    .update({ gateway_status: mark })
    .eq("id", input.organizationId)
    .is("gateway_account_id", null);
  const { data: claimed, error: claimError } = await (row.gateway_status === null
    ? update.is("gateway_status", null)
    : update.eq("gateway_status", row.gateway_status)
  ).select("id");
  if (claimError) {
    logError("[setupSubaccountAction] Erro ao marcar a abertura da subconta:", claimError);
    return fail("Não foi possível ativar a conta agora. Tente de novo em instantes.");
  }
  if (!claimed?.length) return fail(OPENING_IN_PROGRESS);

  const previousStatus = isOpeningStatus(row.gateway_status) ? "not_configured" : row.gateway_status;
  return { ok: true, claim: { mark, previousStatus } };
}

/** Devolve o status de antes, so se a marca ainda e a deste pedido. */
async function releaseSubaccountOpening(
  adminClient: AdminClient,
  organizationId: string,
  claim: { mark: string; previousStatus: string | null },
): Promise<void> {
  const { error } = await adminClient
    .from("organizations")
    .update({ gateway_status: claim.previousStatus })
    .eq("id", organizationId)
    .eq("gateway_status", claim.mark);
  if (error) logWarn("[setupSubaccountAction] Erro ao soltar a marca de abertura:", error);
}

const OPENED_WITHOUT_KEY =
  "O parceiro demorou para confirmar e a conta pode já ter sido aberta. Não tente de novo: avisamos a equipe, que conclui a ativação e te avisa.";

function isTimeout(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  return name === "TimeoutError" || name === "AbortError";
}

/** Ja existe subconta nossa com este e-mail e documento (aberta numa tentativa que perdeu a resposta)? */
async function openedWithoutKey(email: string, cpfCnpj: string): Promise<boolean> {
  try {
    const digits = cpfCnpj.replace(/\D/g, "");
    const found = await findSubAccountsByEmail(email);
    return found.some((account) => (account.cpfCnpj ?? "").replace(/\D/g, "") === digits);
  } catch {
    return false;
  }
}

/**
 * Mensagem segura para a tela a partir do erro do parceiro: aponta o campo a
 * conferir sem repetir a frase dele (que dizia "o e-mail X já está em uso").
 */
function safeActivationError(err: unknown): { error: string; field?: SetupSubaccountField } {
  const raw = (err instanceof Error ? err.message : "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (/\be-?mail\b/.test(raw)) return { field: "email", error: "Não foi possível usar este e-mail. Informe outro e-mail financeiro." };
  if (/\b(cpf|cnpj)\b/.test(raw)) return { field: "cpfCnpj", error: "Confira o CPF ou CNPJ." };
  if (/\b(telefone|celular|phone)\b/.test(raw)) return { field: "mobilePhone", error: "Confira o celular com DDD." };
  if (/\bcep\b|postal/.test(raw)) return { field: "address.postalCode", error: "Confira o CEP." };
  if (/\bnascimento\b|birth/.test(raw)) return { field: "birthDate", error: "Confira a data de nascimento." };
  if (/\b(renda|faturamento|income)\b/.test(raw)) return { field: "incomeValueCents", error: "Confira o faturamento mensal." };
  return { error: "Não foi possível ativar a conta agora. Tente de novo em instantes." };
}

/** As tarifas vivem na coluna gateway_fees; nunca dentro de settings. */
function stripGatewayFees<T extends Record<string, unknown>>(online: T): T {
  return Object.fromEntries(Object.entries(online).filter(([key]) => key !== "gatewayFees")) as T;
}

/**
 * Consulta o status do gateway da organização no banco de dados.
 */
export async function getOrganizationGatewayAction(organizationId: string) {
  return withErrorScope(async () => {
    try {
      await requireSameOrganization(organizationId);
    } catch (err) {
      // Sessao vencida (usuario removido ou inativado): a leitura de fundo nao
      // lanca. Lancada, virava 500 na tela antes de o app mandar para o login.
      if (isApiError(err) && err.httpStatus === 401) return null;
      throw err;
    }
    const adminClient = createSupabaseAdminClient();
    const { data } = await adminClient
      .from("organizations")
      .select(
        "id, gateway_provider, gateway_account_id, gateway_wallet_id, gateway_status, gateway_api_key, gateway_fees, gateway_webhook_url, settings, subscription",
      )
      .eq("id", organizationId)
      .maybeSingle();

    // Tarifas com mais de 24 horas e webhook com URL antiga: atualiza depois da resposta.
    if (data) {
      after(() =>
        refreshGatewayIfNeeded(data).catch((err) =>
          logError("[getOrganizationGatewayAction] Erro ao atualizar a subconta:", err),
        ),
      );
    }

    return {
      gatewayFees: (data?.gateway_fees as OnlinePaymentSettings["gatewayFees"]) ?? undefined,
      provider: data?.gateway_provider || "asaas",
      accountId: data?.gateway_account_id || undefined,
      walletId: data?.gateway_wallet_id || undefined,
      status: data?.gateway_status || "not_configured",
      settings: (data?.settings as Record<string, unknown>) || {},
      subscription: (data?.subscription as Record<string, unknown>) || undefined,
    };
  });
}

/**
 * Atualiza as configurações de cobrança online da organização no Supabase.
 */
export async function updateOrganizationOnlineSettingsAction(
  organizationId: string,
  updates: Partial<OnlinePaymentSettings>,
): Promise<boolean> {
  return withErrorScope(async () => {
    await requireSameOrganization(organizationId, { permissions: ["finance:manage"] });
    try {
      const adminClient = createSupabaseAdminClient();
      const { data: orgData } = await adminClient
        .from("organizations")
        .select("settings")
        .eq("id", organizationId)
        .maybeSingle();

      const currentSettings = (orgData?.settings as Record<string, unknown>) || {};
      const currentOnline =
        (currentSettings.onlinePayments as Record<string, unknown>) || {};
      // So o servidor grava a analise da conta e a situacao da chave (avisos do parceiro e rotina).
      // O encerramento da conta (Zona de perigo) tambem: so closureActions e o painel.
      const {
        asaasStatus: _asaasStatus,
        apiKeyStatus: _apiKeyStatus,
        closure: _closure,
        moneyOutFailures: _moneyOutFailures,
        commercialInfoExpiration: _commercialInfoExpiration,
        balanceBlocks: _balanceBlocks,
        ...safeUpdates
      } = updates;
      void [_asaasStatus, _apiKeyStatus, _closure, _moneyOutFailures, _commercialInfoExpiration, _balanceBlocks];
      // Encerramento pedido ou feito: a cobranca online nao liga de novo.
      if (currentOnline.closure && safeUpdates.enabled === true) return false;

      const { error } = await adminClient
        .from("organizations")
        .update({
          settings: {
            ...currentSettings,
            onlinePayments: stripGatewayFees({
              ...currentOnline,
              ...safeUpdates,
            }),
          },
        })
        .eq("id", organizationId);

      if (error) {
        logError(
          "[updateOrganizationOnlineSettingsAction] Erro ao atualizar settings:",
          error,
        );
        return false;
      }
      return true;
    } catch (err) {
      logError(
        "[updateOrganizationOnlineSettingsAction] Exceção ao atualizar settings:",
        err,
      );
      return false;
    }
  });
}
