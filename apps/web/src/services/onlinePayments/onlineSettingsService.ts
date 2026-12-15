import type { AuditChange, GatewayClosure, OnlinePaymentSettings } from "@gestarahub/contracts";
import { readOp, writeOp, persistLocal, validationError } from "@/services/world/ops";
import { store } from "@/services/world/store";
import { getCurrentActor } from "@/services/world/actor";
import { auditLogService } from "../audit/auditLogService";
import { assertFeature } from "../subscription/subscriptionService";
import { realAccountInBrowser } from "../world/delegate";
import {
  cancelGatewayClosureAction,
  getGatewayClosureCheckAction,
  requestGatewayClosureAction,
  updateOrganizationOnlineSettingsAction,
  type GatewayClosureCheck,
  type GatewayClosureResult,
  type MoneyOutConfirmation,
} from "./actions";
import { clone, currentSettings, validateSettings } from "./onlinePaymentRules";
import type { UpdateOnlinePaymentSettings } from "./onlinePaymentRules";
import { logError } from "@/lib/log";

/** Configuracao de Recebimentos online do espaco. */
const yesNo = (v: boolean | undefined) => (v ? "Sim" : "Não");
const methodsLabel = (m: OnlinePaymentSettings["acceptedMethods"]) =>
  m ? [m.pix && "Pix", m.card && "Cartão", m.boleto && "Boleto"].filter(Boolean).join(", ") || "Nenhuma" : "Todas";

/** Campos da configuracao que entram na Auditoria quando mudam. */
function onlineSettingsChanges(before: OnlinePaymentSettings, next: OnlinePaymentSettings): AuditChange[] {
  const fields: { field: string; label: string; value: (s: OnlinePaymentSettings) => string }[] = [
    { field: "enabled", label: "Cobrança online", value: (s) => (s.enabled ? "Ligada" : "Desligada") },
    { field: "pixKey", label: "Chave Pix", value: (s) => (s.pixKey ? "Cadastrada" : "Sem chave") },
    { field: "defaultExpiresInMinutes", label: "Validade do código (minutos)", value: (s) => String(s.defaultExpiresInMinutes ?? 1440) },
    { field: "passFeeToCustomer", label: "Repassar taxa ao aluno", value: (s) => yesNo(s.passFeeToCustomer) },
    { field: "passFeePix", label: "Repassar taxa no Pix", value: (s) => yesNo(s.passFeePix) },
    { field: "passFeeCard", label: "Repassar taxa no cartão", value: (s) => yesNo(s.passFeeCard) },
    { field: "passFeeBoleto", label: "Repassar taxa no boleto", value: (s) => yesNo(s.passFeeBoleto) },
    { field: "passFeeChoice", label: "Repassar taxa na escolha do aluno", value: (s) => yesNo(s.passFeeChoice) },
    { field: "acceptedMethods", label: "Formas aceitas", value: (s) => methodsLabel(s.acceptedMethods) },
  ];
  return fields
    .map((f) => ({ field: f.field, label: f.label, before: f.value(before), after: f.value(next) }))
    .filter((c) => c.before !== c.after);
}

export const onlineSettingsService = {
  // --- Configuracao -----------------------------------------------------------
  getSettings(): Promise<OnlinePaymentSettings> {
    return readOp(() => clone(currentSettings()));
  },
  /** Sincroniza o status de aprovação da subconta no store do cliente. */
  syncSubaccountApproved(data: {
    gatewayAccountId?: string;
    gatewayWalletId?: string;
    gatewayStatus: "not_configured" | "approved" | "pending" | "rejected";
  }): void {
    store.organization = {
      ...store.organization,
      settings: {
        ...store.organization.settings,
        onlinePayments: {
          ...store.organization.settings?.onlinePayments,
          enabled: true,
          gatewayProvider: "asaas",
          gatewayAccountId: data.gatewayAccountId,
          gatewayWalletId: data.gatewayWalletId,
          gatewayStatus: data.gatewayStatus,
        },
      },
    };
    persistLocal();
  },
  /** Grava em `organization.settings.onlinePayments` (proprietario/gerente). */
  updateSettings(
    payload: UpdateOnlinePaymentSettings,
  ): Promise<OnlinePaymentSettings> {
    return writeOp(async () => {
      assertFeature("online_payments");
      const before = currentSettings();
      if (before.closure && payload.enabled === true) {
        throw validationError([
          { field: "enabled", message: "A conta de recebimento está em encerramento. A cobrança online não liga de novo." },
        ]);
      }
      const pixKey =
        payload.pixKey !== undefined
          ? payload.pixKey.trim() || undefined
          : before.pixKey;
      const next: OnlinePaymentSettings = {
        ...before,
        enabled: payload.enabled ?? before.enabled,
        pixKey,
        defaultExpiresInMinutes:
          payload.defaultExpiresInMinutes ?? before.defaultExpiresInMinutes,
        passFeeToCustomer:
          payload.passFeeToCustomer !== undefined
            ? payload.passFeeToCustomer
            : before.passFeeToCustomer,
        passFeePix:
          payload.passFeePix !== undefined
            ? payload.passFeePix
            : before.passFeePix,
        passFeeCard:
          payload.passFeeCard !== undefined
            ? payload.passFeeCard
            : before.passFeeCard,
        passFeeBoleto: payload.passFeeBoleto ?? before.passFeeBoleto,
        passFeeChoice: payload.passFeeChoice ?? before.passFeeChoice,
        acceptedMethods: payload.acceptedMethods ?? before.acceptedMethods,
      };
      validateSettings(next);
      store.organization = {
        ...store.organization,
        // Mantem a conta do parceiro (ids e situacao), que `currentSettings` nao traz.
        settings: { ...store.organization.settings, onlinePayments: { ...store.organization.settings?.onlinePayments, ...next } },
      };

      if (realAccountInBrowser()) {
        try {
          await updateOrganizationOnlineSettingsAction(store.organization.id, {
            enabled: next.enabled,
            pixKey: next.pixKey,
            defaultExpiresInMinutes: next.defaultExpiresInMinutes,
            passFeeToCustomer: next.passFeeToCustomer,
            passFeePix: next.passFeePix,
            passFeeCard: next.passFeeCard,
            passFeeBoleto: next.passFeeBoleto,
            passFeeChoice: next.passFeeChoice,
            acceptedMethods: next.acceptedMethods,
          });
        } catch (dbErr) {
          logError(
            "[onlinePaymentsService] Erro ao sincronizar settings com Supabase:",
            dbErr,
          );
        }
      }

      // So o que mudou, com antes e depois (antes gravava a cada salvar, mesmo sem
      // mudanca; revisao da Auditoria de 07/12/2026). A chave Pix nunca aparece.
      const changes = onlineSettingsChanges(before, next);
      if (changes.length > 0) {
        const toggled = before.enabled !== next.enabled;
        auditLogService.record({
          action: "updated",
          target: { type: "settings", label: "Pagamento online" },
          predicate: toggled
            ? `${next.enabled ? "ligou" : "desligou"} a cobrança online`
            : "mudou a configuração do pagamento online",
          changes,
          security: true,
        });
      }
      return clone(currentSettings());
    });
  },

  // --- Encerrar a conta de recebimento (Zona de perigo, doc product/24 §8.1) ----
  /** Saldo, a liberar, cobrancas abertas e o que trava o pedido. */
  closureCheck(): Promise<GatewayClosureCheck> {
    return readOp(async () => {
      if (realAccountInBrowser()) return getGatewayClosureCheckAction(store.organization.id);
      const settings = { ...store.organization.settings?.onlinePayments, ...currentSettings() };
      const hasAccount = Boolean(settings.gatewayAccountId);
      const openOnlineCount = store.onlinePayments.filter((p) => p.status === "awaiting").length;
      return {
        hasAccount,
        closure: settings.closure,
        balanceCents: 0,
        awaitingReleaseCents: 0,
        openOnlineCount,
        openDisputes: 0,
        blockedReason: !hasAccount
          ? "Este espaço não tem conta de recebimento aberta."
          : settings.closure
            ? "O encerramento já foi pedido."
            : undefined,
      };
    });
  },
  /** Pede o encerramento. Codigo errado volta com `codeError` (nada foi feito). */
  requestClosure(confirmation?: MoneyOutConfirmation): Promise<GatewayClosureResult> {
    return writeOp(async () => {
      let closure: GatewayClosure;
      let canceledCount = 0;
      if (realAccountInBrowser()) {
        const res = await requestGatewayClosureAction(store.organization.id, confirmation);
        if (!res.success || !res.closure) return res;
        closure = res.closure;
        canceledCount = res.canceledCount ?? 0;
      } else {
        const settings = { ...store.organization.settings?.onlinePayments, ...currentSettings() };
        if (!settings.gatewayAccountId || settings.closure) {
          throw validationError([{ field: "closure", message: "Este espaço não tem conta de recebimento para encerrar." }]);
        }
        closure = { status: "requested", requestedAt: new Date().toISOString(), requestedByName: getCurrentActor()?.name };
        for (const p of store.onlinePayments) {
          if (p.status === "awaiting") {
            p.status = "canceled";
            canceledCount += 1;
          }
        }
        auditLogService.record({
          action: "updated",
          target: { type: "settings", label: "Conta de recebimento" },
          predicate: "pediu o encerramento da conta de recebimento",
          security: true,
        });
      }
      setClosure(closure);
      return { success: true, closure, canceledCount };
    });
  },
  /** Desiste do pedido enquanto a equipe nao encerrou. */
  cancelClosure(): Promise<GatewayClosureResult> {
    return writeOp(async () => {
      if (realAccountInBrowser()) {
        const res = await cancelGatewayClosureAction(store.organization.id);
        if (!res.success) return res;
      } else {
        auditLogService.record({
          action: "updated",
          target: { type: "settings", label: "Conta de recebimento" },
          predicate: "desistiu do encerramento da conta de recebimento",
          security: true,
        });
      }
      setClosure(undefined);
      return { success: true };
    });
  },
};

/** Grava o encerramento no store da tela (o servidor ja gravou no banco). */
function setClosure(closure: GatewayClosure | undefined): void {
  const current = store.organization.settings?.onlinePayments ?? { enabled: false };
  store.organization = {
    ...store.organization,
    settings: {
      ...store.organization.settings,
      onlinePayments: { ...current, enabled: closure ? false : current.enabled, closure },
    },
  };
  persistLocal();
}
