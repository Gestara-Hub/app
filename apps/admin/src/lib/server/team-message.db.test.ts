import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ownerSql } from "@/test/local";

/** Mensagem da equipe ao dono e aos gerentes, no banco local. O SES e sempre de mentira. */
type Mail = { to: { email: string }[]; subject: string; text: string };
const ses = vi.hoisted(() => ({ mails: [] as unknown[], refuse: "" }));
vi.mock("@gestarahub/core/ses", async (original) => ({
  ...(await original<typeof import("@gestarahub/core/ses")>()),
  sesCredentialsFromEnv: () => ({ accessKeyId: "x", secretAccessKey: "x", region: "us-east-2" }),
  sendSesEmail: async (mail: Mail) => {
    ses.mails.push(mail);
    return mail.to[0].email === ses.refuse ? { ok: false, status: 400, error: "recusado" } : { ok: true, messageId: "ses-x" };
  },
}));

const { listTeamMessageRecipients, sendTeamMessage } = await import("./team-message");

const db = ownerSql();
const org = `msg-${randomUUID()}`;
const auth: string[] = [];
const person = (key: string) => ({ id: `${key}-${org}`, email: `${key}-${org}@gestarahub-local.dev` });
let admin: { id: string; name: string };

async function user(key: string, name: string, profile: string, status = "active", login = true) {
  const { id, email } = person(key);
  let authId: string | null = null;
  if (login) {
    authId = randomUUID();
    auth.push(authId);
    await db`insert into auth.users (id, email) values (${authId}, ${email})`;
  }
  await db`insert into public.users (id, organization_id, name, email, profile, status, auth_user_id) values (${id}, ${org}, ${name}, ${email}, ${profile}, ${status}, ${authId})`;
}

beforeAll(async () => {
  // Admin proprio: o banco da CI comeca sem nenhum.
  const adminAuthId = randomUUID();
  const adminEmail = person("admin").email;
  auth.push(adminAuthId);
  await db`insert into auth.users (id, email) values (${adminAuthId}, ${adminEmail})`;
  [admin] = await db<{ id: string; name: string }[]>`
    insert into platform.admins (auth_user_id, name, email, role) values (${adminAuthId}, 'Admin Teste', ${adminEmail}, 'platform_owner') returning id, name`;
  await db`insert into public.organizations (id, name, status, model) values (${org}, 'Studio Teste', 'active', 'classes')`;
  await user("dona", "Zélia Souza", "owner");
  await user("gerente", "Beto Lima", "manager");
  await user("inativo", "Caio Reis", "manager", "inactive");
  await user("convidado", "Davi Reis", "manager", "active", false);
  await user("professor", "Eva Reis", "professional");
});
beforeEach(() => {
  ses.mails.length = 0;
  ses.refuse = "";
});
afterAll(async () => {
  await db`delete from platform.support_threads where organization_id = ${org}`;
  await db`delete from platform.admins where id = ${admin.id}`;
  await db`delete from public.users where organization_id = ${org}`;
  await db`delete from public.organizations where id = ${org}`;
  for (const id of auth) await db`delete from auth.users where id = ${id}`;
  await db.end();
});

const space = { id: org, name: "Studio Teste", planTier: "free" };

describe("mensagem da equipe", () => {
  it("podem receber o dono, primeiro, e os gerentes ativos com login", async () => {
    const list = await listTeamMessageRecipients(org, person("dona").id);
    expect(list.map((r) => [r.name, r.profile])).toEqual([
      ["Zélia Souza", "owner"],
      ["Beto Lima", "manager"],
    ]);
  });

  it("cada pessoa tem a própria conversa e o próprio e-mail, com o próprio nome", async () => {
    const recipients = await listTeamMessageRecipients(org, person("dona").id);
    ses.refuse = person("gerente").email;
    const results = await sendTeamMessage({ space, recipients, subject: "Dica para {espaço}", body: "Oi, {nome}!", admin });
    expect(results.map((r) => r.emailed)).toEqual([true, false]);
    expect((ses.mails as Mail[]).map((m) => [m.to[0].email, m.subject, m.text.split("\n")[0]])).toEqual([
      [person("dona").email, "Dica para Studio Teste", "Oi, Zélia!"],
      [person("gerente").email, "Dica para Studio Teste", "Oi, Beto!"],
    ]);
    // O e-mail recusado nao desfaz a conversa, e um nao ve a do outro.
    for (const [key, text] of [["dona", "Oi, Zélia!"], ["gerente", "Oi, Beto!"]]) {
      const threads = await db`select last_preview, unread from public.support_list_threads(${org}, ${person(key).id})`;
      expect(threads).toMatchObject([{ last_preview: text, unread: 1 }]);
    }
  });
});
