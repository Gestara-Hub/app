import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getEnv } from "./env";

/**
 * Unico modulo do painel que usa a chave de servico do Supabase: o Auth (criar
 * o login de quem foi convidado, gerar o link de convite, reiniciar o segundo
 * fator, desfazer um login sem uso) e, desde 14/12/2026, apagar os arquivos de
 * um espaco excluido de vez (Storage, prefixo "<espaco>/"). Nunca le nem grava
 * dados de espaco no banco (isso e do papel `platform_app`). Sem a chave, o
 * convite e o "Excluir de vez" ficam desligados.
 */
export class AuthAdminUnavailable extends Error {
  constructor() {
    super("O convite de administradores não está configurado neste ambiente.");
  }
}

function client() {
  const env = getEnv();
  if (!env.ADMIN_SERVICE_ROLE_KEY) throw new AuthAdminUnavailable();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.ADMIN_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
}

export function inviteEnabled(): boolean {
  return Boolean(getEnv().ADMIN_SERVICE_ROLE_KEY);
}

/** Cria o login (sem senha conhecida, com o marcador de plataforma) e devolve o id. */
export async function createLogin(input: { email: string; name: string }): Promise<string> {
  const { data, error } = await client().auth.admin.createUser({
    email: input.email,
    email_confirm: true,
    app_metadata: { platform: true },
    user_metadata: { name: input.name },
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message ?? "sem resposta"}`);
  return data.user.id;
}

/** Link de uso unico para a pessoa criar a senha. O codigo nunca e gravado nem registrado em log. */
export async function inviteLink(email: string): Promise<string> {
  const { data, error } = await client().auth.admin.generateLink({ type: "recovery", email });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) throw new Error(`generateLink: ${error?.message ?? "sem resposta"}`);
  return `${getEnv().ADMIN_PUBLIC_URL}/accept?token_hash=${encodeURIComponent(hash)}`;
}

export async function deleteLogin(authUserId: string): Promise<void> {
  await client().auth.admin.deleteUser(authUserId);
}

/** Desliga o codigo por e-mail da pessoa (o marcador fica no `app_metadata`, que so o servidor grava). */
export async function clearEmailTwoFactor(authUserId: string): Promise<void> {
  const { error } = await client().auth.admin.updateUserById(authUserId, { app_metadata: { two_factor_email: false } });
  if (error) throw new Error(`updateUserById: ${error.message}`);
}

/** Remove os apps autenticadores da pessoa: no proximo login ela cadastra um novo. */
export async function resetFactors(authUserId: string): Promise<number> {
  const supabase = client();
  const { data, error } = await supabase.auth.admin.mfa.listFactors({ userId: authUserId });
  if (error) throw new Error(`listFactors: ${error.message}`);
  for (const factor of data.factors) {
    const result = await supabase.auth.admin.mfa.deleteFactor({ id: factor.id, userId: authUserId });
    if (result.error) throw new Error(`deleteFactor: ${result.error.message}`);
  }
  return data.factors.length;
}

const FILES_BUCKET = "attachments";
const PAGE = 1000;

/**
 * Apaga todos os arquivos de um espaco no Storage ("<espaco>/<pasta>/<arquivo>",
 * como o app grava). Devolve quantos saíram. Chamar de novo e seguro.
 */
export async function removeSpaceFiles(organizationId: string): Promise<number> {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(organizationId)) throw new Error("Espaço inválido.");
  const storage = client().storage.from(FILES_BUCKET);
  const paths: string[] = [];
  const listAll = async (prefix: string) => {
    const found: { name: string; id: string | null }[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await storage.list(prefix, { limit: PAGE, offset });
      if (error) throw new Error(`storage.list: ${error.message}`);
      found.push(...(data ?? []).map((item) => ({ name: item.name, id: item.id ?? null })));
      if (!data || data.length < PAGE) return found;
    }
  };
  for (const entry of await listAll(organizationId)) {
    if (entry.id) {
      paths.push(`${organizationId}/${entry.name}`);
      continue;
    }
    // Pasta: os arquivos estao um nivel abaixo.
    for (const file of await listAll(`${organizationId}/${entry.name}`)) {
      if (file.id) paths.push(`${organizationId}/${entry.name}/${file.name}`);
    }
  }
  for (let i = 0; i < paths.length; i += PAGE) {
    const { error } = await storage.remove(paths.slice(i, i + PAGE));
    if (error) throw new Error(`storage.remove: ${error.message}`);
  }
  return paths.length;
}

/** Login de quem so estava num espaco excluido de vez. Login que ja nao existe conta como feito. */
export async function deleteSpaceLogin(authUserId: string): Promise<void> {
  const { error } = await client().auth.admin.deleteUser(authUserId);
  if (error && error.status !== 404) throw new Error(`deleteUser: ${error.message}`);
}
