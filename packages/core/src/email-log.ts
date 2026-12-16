/**
 * Registro dos e-mails enviados (doc technical/34): os tipos e o que vai para a
 * tabela `email_log`. Nunca o texto do e-mail, link ou codigo.
 */

/** Tipos de e-mail e como aparecem no painel. `internal`: vai para a equipe, nao para o espaco. */
export const EMAIL_KINDS = {
  signup_link: { label: "Link de cadastro" },
  welcome: { label: "Boas-vindas" },
  invitation: { label: "Convite para a equipe" },
  password_reset: { label: "Nova senha" },
  email_change: { label: "Troca de e-mail: confirmação" },
  email_changed_notice: { label: "Troca de e-mail: aviso" },
  access_code: { label: "Código de acesso ou confirmação" },
  two_factor_reset: { label: "Duas etapas reiniciadas" },
  plan_notice: { label: "Aviso do plano ou da conta" },
  space_notice: { label: "Aviso do espaço" },
  event_ticket: { label: "Ingresso de evento" },
  team_message: { label: "Mensagem da equipe" },
  activation_tip: { label: "Dica automática de início" },
  support_reply: { label: "Resposta do suporte" },
  support_notice: { label: "Aviso de chamado à equipe", internal: true },
  support_digest: { label: "Resumo do suporte à equipe", internal: true },
  error_digest: { label: "Aviso de erros à equipe", internal: true },
  accounting_notice: { label: "Aviso à contabilidade", internal: true },
  admin_invitation: { label: "Convite para o painel", internal: true },
} as const satisfies Record<string, { label: string; internal?: boolean }>;

export type EmailKind = keyof typeof EMAIL_KINDS;

export const EMAIL_KIND_LIST = Object.keys(EMAIL_KINDS) as EmailKind[];

export function emailKindLabel(kind: string): string {
  return (EMAIL_KINDS as Record<string, { label: string }>)[kind]?.label ?? kind;
}

/** Tipos que nao aparecem na aba do espaco: foram para a equipe. */
export const INTERNAL_EMAIL_KINDS = EMAIL_KIND_LIST.filter((kind) => "internal" in EMAIL_KINDS[kind]);

/** Vao para aluno ou publico: o endereco so entra mascarado. */
const MASKED_KINDS: readonly EmailKind[] = ["event_ticket"];

/** "ana.silva@gmail.com" vira "an***@gmail.com". */
export function maskEmailAddress(email: string): string {
  const [local, domain] = email.trim().split("@");
  if (!local || !domain) return "***";
  return `${local.slice(0, local.length > 2 ? 2 : 1)}***@${domain}`;
}

export interface EmailLogEntry {
  organizationId: string | null;
  kind: EmailKind;
  toEmail: string;
  subject: string;
  status: "sent" | "failed";
  error: string | null;
  sesMessageId: string | null;
}

/** Monta a linha do registro a partir do resultado do envio. */
export function emailLogEntry(
  input: { kind: EmailKind; toEmail: string; subject: string; organizationId?: string | null },
  result: { ok: true; messageId?: string } | { ok: false; status?: number; error: string },
): EmailLogEntry {
  const address = input.toEmail.trim();
  const masked = MASKED_KINDS.includes(input.kind);
  const toEmail = masked ? maskEmailAddress(address) : address;
  // O SES repete o endereco na recusa: no tipo mascarado ele tambem sai do erro.
  const failure = result.ok ? null : `${result.status ?? "rede"}: ${result.error}`;
  return {
    organizationId: input.organizationId ?? null,
    kind: input.kind,
    toEmail: toEmail.slice(0, 320),
    subject: input.subject.slice(0, 300),
    status: result.ok ? "sent" : "failed",
    error: (masked && address ? failure?.replaceAll(address, toEmail) : failure)?.slice(0, 500) ?? null,
    sesMessageId: (result.ok && result.messageId) || null,
  };
}
