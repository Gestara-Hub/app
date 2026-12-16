import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ownerSql } from "@/test/local";

/** Rotina dos e-mails automaticos (doc product/33) no banco local. O SES e sempre de mentira. */
type Mail = { to: { email: string }[]; from: { name: string }; subject: string; text: string };
const ses = vi.hoisted(() => ({ mails: [] as unknown[], ok: true }));
vi.mock("@gestarahub/core/ses", async (original) => ({
  ...(await original<typeof import("@gestarahub/core/ses")>()),
  sesCredentialsFromEnv: () => ({ accessKeyId: "x", secretAccessKey: "x", region: "us-east-2" }),
  sendSesEmail: async (mail: unknown) => {
    ses.mails.push(mail);
    return ses.ok ? { ok: true, messageId: "ses-x" } : { ok: false, status: 400, error: "recusado" };
  },
}));

const { runActivationEmails, writeActivationSettings, readActivationSettings, stopSpaceActivation, resumeSpaceActivation, readSpaceActivation } = await import("./activation-emails");

const db = ownerSql();
const orgs: string[] = [];
const mails = () => ses.mails as Mail[];
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
let before: unknown;

async function space(options: { classes?: boolean; students?: boolean; enrolled?: boolean; domain?: string } = {}) {
  const id = `act-${randomUUID()}`;
  orgs.push(id);
  const email = `dona-${id}@${options.domain ?? "gestarahub-local.dev"}`;
  await db`insert into public.organizations (id, name, status, model) values (${id}, 'Studio Teste', 'active', 'classes')`;
  await db`insert into public.users (id, organization_id, name, email, profile, status) values (${`u-${id}`}, ${id}, 'Ana Souza', ${email}, 'owner', 'active')`;
  const unit = `un-${id}`;
  const group = `g-${id}`;
  const student = `c-${id}`;
  if (options.classes) {
    await db`insert into public.units (id, organization_id, name) values (${unit}, ${id}, 'Unidade')`;
    await db`insert into public.professionals (id, organization_id, unit_id, name) values (${`p-${id}`}, ${id}, ${unit}, 'Professor')`;
    await db`insert into public.class_groups (id, organization_id, unit_id, name, instructor_id, start_date)
             values (${group}, ${id}, ${unit}, 'Turma', ${`p-${id}`}, current_date)`;
  }
  if (options.students) await db`insert into public.clients (id, organization_id, name) values (${student}, ${id}, 'Aluno')`;
  if (options.enrolled) await db`insert into public.enrollments (organization_id, class_group_id, student_id) values (${id}, ${group}, ${student})`;
  return { id, email };
}
const sentTo = (email: string) => mails().filter((mail) => mail.to[0].email === email);

beforeAll(async () => {
  [before] = await db`select value from platform.settings where key = 'activation_emails'`;
  await db`delete from platform.settings where key = 'activation_emails'`;
});
beforeEach(() => {
  ses.mails.length = 0;
  ses.ok = true;
});
afterAll(async () => {
  await db`delete from public.email_log where organization_id = any(${orgs})`;
  await db`delete from public.organizations where id = any(${orgs})`;
  await db`delete from platform.settings where key = 'activation_emails'`;
  if (before) await db`insert into platform.settings (key, value) values ('activation_emails', ${db.json((before as { value: never }).value)})`;
  await db.end();
});

describe("e-mails automáticos de início", () => {
  it("nasce desligada: ninguém recebe; espaço de antes de ligar também não", async () => {
    const old = await space();
    expect(await runActivationEmails(inDays(1))).toEqual({ enabled: false, sent: 0, failed: 0 });
    await writeActivationSettings({ enabled: true });
    const first = await readActivationSettings();
    expect(first).toMatchObject({ enabled: true, senderName: null });
    // Trocar quem assina nao desliga nem muda desde quando vale.
    await writeActivationSettings({ senderName: "Beto" });
    expect(await readActivationSettings()).toEqual({ ...first, senderName: "Beto" });
    await runActivationEmails(inDays(1));
    expect(sentTo(old.email)).toHaveLength(0);
  });

  it("dois e-mails no máximo, sem repetir, assinados e registrados", async () => {
    const { id, email } = await space();
    await runActivationEmails(inDays(0));
    expect(sentTo(email)).toHaveLength(0);
    await Promise.all([runActivationEmails(inDays(1)), runActivationEmails(inDays(1))]);
    expect(sentTo(email)).toHaveLength(1);
    expect(sentTo(email)[0]).toMatchObject({ from: { name: "Beto · GestaraHub" }, subject: "Por onde começar no GestaraHub" });
    await db`update platform.activation_emails set sent_at = now() where organization_id = ${id}`;
    await runActivationEmails(inDays(3));
    expect(sentTo(email)).toHaveLength(1);
    await runActivationEmails(inDays(5));
    await runActivationEmails(inDays(12));
    expect(sentTo(email)).toHaveLength(2);
    expect(sentTo(email)[1].subject).toBe("O que faltou para você?");
    const log = await db`select kind, status from public.email_log where organization_id = ${id}`;
    expect(log.map((row) => ({ ...row }))).toEqual([{ kind: "activation_tip", status: "sent" }, { kind: "activation_tip", status: "sent" }]);
  });

  it("cita o passo que falta; matriculado, em conversa ou de teste não recebe", async () => {
    const noStudents = await space({ classes: true });
    const noEnrollment = await space({ classes: true, students: true });
    const done = await space({ classes: true, students: true, enrolled: true });
    const talking = await space();
    const fake = await space({ domain: "studio.test" });
    await db`insert into platform.support_threads (organization_id, user_id, user_name, user_email, subject, status)
             values (${talking.id}, 'u', 'Ana', ${talking.email}, 'Oi', 'waiting_customer')`;
    await runActivationEmails(inDays(3));
    expect(sentTo(noStudents.email)[0].text).toContain("falta cadastrar os alunos");
    expect(sentTo(noEnrollment.email)[0].text).toContain("falta só matricular");
    for (const other of [done, talking, fake]) expect(sentTo(other.email)).toHaveLength(0);
  });

  it("sem nome, sai da Equipe GestaraHub", async () => {
    await writeActivationSettings({ senderName: null });
    const { email } = await space();
    await runActivationEmails(inDays(1));
    expect(sentTo(email)[0]).toMatchObject({ from: { name: "Equipe GestaraHub" } });
    expect(sentTo(email)[0].text).toContain("Aqui é a equipe do GestaraHub");
    expect(sentTo(email)[0].text.match(/Equipe GestaraHub/g)).toHaveLength(1);
  });

  it("link do e-mail para os envios e a equipe não desfaz; parado pela equipe pode voltar", async () => {
    const byOwner = await space();
    await runActivationEmails(inDays(1));
    const token = /\/p\/dicas\/([0-9a-f-]{36})/.exec(sentTo(byOwner.email)[0].text)?.[1] ?? "";
    const [{ unknown }] = await db`select public.stop_activation_emails(${randomUUID()}::uuid) as unknown`;
    const [{ ok }] = await db`select public.stop_activation_emails(${token}::uuid) as ok`;
    expect([unknown, ok]).toEqual([false, true]);
    expect(await resumeSpaceActivation(byOwner.id)).toBe(false);
    await runActivationEmails(inDays(6));
    expect(sentTo(byOwner.email)).toHaveLength(1);

    const byTeam = await space();
    await stopSpaceActivation(byTeam.id, "Beto Lima");
    expect((await readSpaceActivation(byTeam.id)).stopped).toMatchObject({ by: "team", adminName: "Beto Lima" });
    await runActivationEmails(inDays(1));
    expect(sentTo(byTeam.email)).toHaveLength(0);
    expect(await resumeSpaceActivation(byTeam.id)).toBe(true);
    await runActivationEmails(inDays(1));
    expect(sentTo(byTeam.email)).toHaveLength(1);
  });

  it("recusa do SES conta como tentativa e aparece no resultado", async () => {
    const { id } = await space();
    ses.ok = false;
    expect((await runActivationEmails(inDays(1))).failed).toBeGreaterThan(0);
    const [row] = await db`select attempt, delivered_to_ses from platform.activation_emails where organization_id = ${id}`;
    expect({ ...row }).toEqual({ attempt: 1, delivered_to_ses: false });
  });
});
