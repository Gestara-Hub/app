import "server-only";
import { AuthAdminUnavailable, deleteSpaceLogin, inviteEnabled, removeSpaceFiles } from "./auth-admin";
import { sql } from "./db";
import { PrivacyError } from "./privacy";
import { requestInfo } from "./request";

/**
 * "Excluir de vez" (Zona de perigo etapa 4, 14/12/2026, doc product/24 §8.3):
 * 1. banco, numa transacao (`platform.purge_space`, migracao 124): apaga a
 *    operacao, anonimiza o que a lei manda guardar e marca 'deleted';
 * 2. arquivos do espaco no Storage;
 * 3. logins que nao entram em outro espaco (Auth); os outros so se desligam.
 * Os passos 2 e 3 rodam de novo com `finishSpacePurge` se algo falhar.
 */

export interface SpacePurgeResult {
  counts: Record<string, number> | null;
  filesRemoved: number;
  loginsDeleted: number;
  loginsDetached: number;
  /** O que nao saiu (arquivos ou logins); "Terminar a exclusao" tenta de novo. */
  failures: string[];
}

export async function purgeSpace(input: {
  organizationId: string;
  reason: string;
  admin: { id: string; name: string };
  /** Bloqueado por abuso: os 7 dias da equipe no lugar dos 30 do dono (migracao 137). */
  abuse?: boolean;
}): Promise<SpacePurgeResult> {
  // Sem a chave de servico, os arquivos e logins ficariam: nem comeca.
  if (!inviteEnabled()) throw new AuthAdminUnavailable();
  const { ip, userAgent } = await requestInfo();
  let counts: Record<string, number>;
  try {
    const { organizationId: org, reason, admin } = input;
    const [row] = input.abuse
      ? await sql()<{ counts: Record<string, number> }[]>`
          select platform.purge_abusive_space(${org}, ${reason}, ${admin.id}, ${admin.name}, ${ip}, ${userAgent}) as counts`
      : await sql()<{ counts: Record<string, number> }[]>`
          select platform.purge_space(${org}, ${reason}, ${admin.id}, ${admin.name}, ${ip}, ${userAgent}) as counts`;
    counts = row.counts;
  } catch (error) {
    const pg = error as { code?: string; message?: string };
    if (pg.code === "22023" || pg.code === "P0002") throw new PrivacyError(pg.message ?? "Não foi possível excluir.");
    throw error;
  }
  return { ...(await finishSpacePurge(input.organizationId)), counts };
}

/** Arquivos e logins de um espaco ja excluido de vez. Seguro de repetir. */
export async function finishSpacePurge(organizationId: string): Promise<SpacePurgeResult> {
  if (!inviteEnabled()) throw new AuthAdminUnavailable();
  const failures: string[] = [];
  let filesRemoved = 0;
  try {
    filesRemoved = await removeSpaceFiles(organizationId);
  } catch {
    failures.push("os arquivos do espaço");
  }
  const logins = await sql()<{ auth_user_id: string }[]>`select auth_user_id::text from platform.purged_space_logins(${organizationId})`;
  let loginsDeleted = 0;
  for (const login of logins) {
    try {
      await deleteSpaceLogin(login.auth_user_id);
      loginsDeleted += 1;
    } catch {
      failures.push("um login");
    }
  }
  const [detached] = await sql()<{ n: number }[]>`select platform.detach_purged_space_logins(${organizationId}) as n`;
  return { counts: null, filesRemoved, loginsDeleted, loginsDetached: detached?.n ?? 0, failures };
}
