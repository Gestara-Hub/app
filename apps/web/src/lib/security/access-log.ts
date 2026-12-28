import { isIP } from "node:net";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/log";
import { keepRequestAlive } from "@/lib/log/server-sink";
import { requestIp } from "./request-ip";

/**
 * Registros de acesso (28/12/2026, migracao 144, doc technical/21): data, hora
 * e IP de quem usa o app, guardados 6 meses (Marco Civil, art. 15). Entrada e
 * cadastro gravam sempre; o uso, uma vez por pessoa, IP e hora. O app so
 * acrescenta: nao le nem apaga. O IP nunca vai para log nem para o painel.
 * Gravar nunca atrasa nem derruba a resposta.
 */
export type AccessKind = "login" | "signup" | "use";

export interface AccessInput {
  kind: AccessKind;
  userId: string;
  organizationId?: string;
}

/** Usos ja gravados por este processo na hora (o banco tambem nao repete). */
const seen = new Set<string>();
const SEEN_MAX = 5_000;

export function recordAccess(input: AccessInput): void {
  keepRequestAlive(
    writeAccess(input).catch((err) => logError("[accessLog] Registro de acesso não gravado:", err)),
  );
}

async function writeAccess(input: AccessInput): Promise<void> {
  const raw = await requestIp();
  const ip = raw && isIP(raw) ? raw : null;
  const key = `${input.userId}|${input.organizationId ?? ""}|${ip ?? ""}|${Math.floor(Date.now() / 3_600_000)}`;
  if (input.kind === "use") {
    if (seen.has(key)) return;
    if (seen.size >= SEEN_MAX) seen.clear();
    seen.add(key);
  }
  const { error } = await createSupabaseAdminClient().rpc("record_access", {
    p_kind: input.kind,
    p_user_id: input.userId,
    p_organization_id: input.organizationId ?? null,
    p_ip: ip,
  });
  if (error) {
    seen.delete(key);
    throw error;
  }
}
