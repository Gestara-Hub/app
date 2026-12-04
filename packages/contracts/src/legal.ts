import type { DateTimeISO, Id } from "./common";

/** v1.1 (02/11/2026): identificacao da empresa, arrependimento, incidentes, Google, suboperadores, exclusao. Mudar aqui pede o aceite de novo no app. */
// v1.3 (24/11/2026): dados recebidos da Meta, resumo em ingles, WhatsApp oficial e custo, estorno do plano.
// v1.4 (04/12/2026): homologacao BaaS do Asaas: servicos financeiros prestados pelo Asaas
// (clausula modelo do playbook), GestaraHub como integrador tecnologico e suporte do Asaas.
export const CURRENT_PLATFORM_TERMS_VERSION = "v1.4-2026-12";
// v1.1 (22/10/2026): tarifa do parceiro separada da taxa do GestaraHub,
// repasse ao aluno e dados enviados para abrir a conta.
// v1.2 (04/12/2026): homologacao BaaS do Asaas: clausula modelo de servicos financeiros,
// sem "intermediacao" nem retencao de valores pelo GestaraHub, e suporte do Asaas.
export const CURRENT_SUBACCOUNT_TERMS_VERSION = "subaccount-v1.2";

export type ConsentType =
  | "platform_terms"
  | "privacy_policy"
  | "subaccount_brokerage"
  | "minor_guardian";

export interface LegalConsent {
  id: Id;
  organizationId: Id;
  userId: Id;
  consentType: ConsentType;
  termsVersion: string;
  ipAddress?: string;
  userAgent?: string;
  documentHash?: string;
  metadata?: Record<string, unknown>;
  acceptedAt: DateTimeISO;
}

export interface RecordLegalConsentInput {
  consentType: ConsentType;
  termsVersion: string;
  organizationId?: string;
  userId?: string;
  documentHash?: string;
  metadata?: Record<string, unknown>;
}

export interface LegalConsentResult {
  success: boolean;
  consentId?: string;
  acceptedAt?: string;
  error?: string;
}
