import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { keepRequestAlive, requestOrganizationId, requestUserId } from "@/lib/log/server-sink";

/**
 * Eventos de seguranca (22/12/2026, migracao 138): pedido recusado, arquivo
 * recusado, cadastro barrado, limite estourado, cadastro e entrada. Alimentam a
 * tela Seguranca do painel e a aba Atividade do espaco. Nunca o e-mail inteiro
 * nem o endereco IP: so a marca do IP (HMAC), que agrupa contas da mesma
 * conexao sem guardar o endereco. Gravar nunca derruba a resposta.
 */
export type SecurityEventKind = "denied" | "upload_refused" | "signup_blocked" | "rate_limited" | "signup" | "login";

export interface SecurityEventInput {
  kind: SecurityEventKind;
  /** Acao ou rota ("clients.create", "upload.type", "signup"). */
  event: string;
  /** Motivo curto ou dominio do e-mail; nunca dado pessoal. */
  detail?: string;
  userId?: string;
  organizationId?: string;
}

/** No maximo 300 eventos por pessoa (ou conexao) a cada 10 minutos: uma enxurrada nao enche a tabela. */
const FLOOD_LIMIT = 300;

export function recordSecurityEvent(input: SecurityEventInput): void {
  keepRequestAlive(
    writeSecurityEvent({
      ...input,
      userId: input.userId ?? requestUserId(),
      organizationId: input.organizationId ?? requestOrganizationId(),
    }).catch(() => undefined),
  );
}

async function writeSecurityEvent(input: SecurityEventInput): Promise<void> {
  const ipMark = markIp(await requestIp());
  const { checkRateLimit } = await import("./rate-limit");
  const source = input.userId ?? ipMark ?? "anon";
  if (!(await checkRateLimit({ key: `sec_events:${source}`, maxRequests: FLOOD_LIMIT, windowSeconds: 600 }))) return;
  await createSupabaseAdminClient()
    .from("security_events")
    .insert({
      kind: input.kind,
      event: input.event.slice(0, 120),
      detail: input.detail ? input.detail.slice(0, 300) : null,
      user_id: input.userId ?? null,
      organization_id: input.organizationId ?? null,
      ip_mark: ipMark,
    });
}

async function requestIp(): Promise<string | undefined> {
  try {
    const list = await headers();
    const raw = list.get("x-vercel-forwarded-for") ?? list.get("x-forwarded-for") ?? list.get("x-real-ip");
    return raw?.split(",")[0]?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/** Marca do IP: HMAC com segredo do servidor, 16 caracteres. Mesma conexao, mesma marca; o endereco nao volta. */
export function markIp(ip: string | undefined): string | null {
  if (!ip) return null;
  const secret = process.env.SECURITY_IP_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  return createHmac("sha256", secret).update(ip).digest("hex").slice(0, 16);
}

/** Dominio do e-mail (o resto nao vai para o registro). */
export function emailDomain(email: string): string {
  return email.split("@")[1]?.toLowerCase().slice(0, 120) ?? "";
}
