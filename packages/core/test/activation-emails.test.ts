import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTIVATION_STEPS, activationEmail, activationEmailFor, areaStartsWithCourse, isValidSenderName, type ActivationSpace } from "../src/activation-emails.ts";
import { renderTeamMessageEmail } from "../src/email-layouts.ts";

// Terca-feira, 15/12/2026, 9h em Brasilia (a hora da rotina).
const now = new Date("2026-12-15T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
const space = (over: Partial<ActivationSpace> = {}): ActivationSpace => ({
  createdAt: ago(1), classes: 0, students: 0, enrollments: 0, lastRecordAt: null, emailsSent: 0, firstStep: null, lastEmailAt: null, ...over,
});

test("não cadastrou nada: no dia seguinte, e de novo 4 dias depois", () => {
  assert.deepEqual(activationEmailFor(space(), now), { step: "start", attempt: 1 });
  // Criado ontem às 23h30 em Brasilia (já é dia 15 em UTC): conta como ontem.
  assert.deepEqual(activationEmailFor(space({ createdAt: new Date("2026-12-15T02:30:00Z") }), now), { step: "start", attempt: 1 });
  assert.equal(activationEmailFor(space({ createdAt: new Date("2026-12-15T10:00:00Z") }), now), null);
  assert.equal(activationEmailFor(space({ createdAt: ago(4), emailsSent: 1, firstStep: "start", lastEmailAt: ago(3) }), now), null);
  assert.deepEqual(activationEmailFor(space({ createdAt: ago(5), emailsSent: 1, firstStep: "start", lastEmailAt: ago(4) }), now), { step: "question", attempt: 2 });
});

test("parou no meio: 3 dias sem cadastro novo, citando o que falta", () => {
  const base = { createdAt: ago(6), lastRecordAt: ago(3) };
  assert.equal(activationEmailFor(space({ ...base, classes: 1, lastRecordAt: ago(2) }), now), null);
  assert.equal(activationEmailFor(space({ ...base, students: 4 }), now)?.step, "class");
  assert.equal(activationEmailFor(space({ ...base, classes: 1 }), now)?.step, "students");
  assert.equal(activationEmailFor(space({ ...base, classes: 1, students: 4 }), now)?.step, "enroll");
});

test("2º e-mail: o passo para quem começou depois das boas-vindas, a pergunta para quem seguiu parado", () => {
  const stalled = { createdAt: ago(12), lastRecordAt: ago(3), classes: 1, emailsSent: 1, lastEmailAt: ago(5) };
  assert.deepEqual(activationEmailFor(space({ ...stalled, firstStep: "start" }), now), { step: "students", attempt: 2 });
  assert.deepEqual(activationEmailFor(space({ ...stalled, firstStep: "class" }), now), { step: "question", attempt: 2 });
});

test("para com matrícula, com 2 enviados ou com espaço antigo", () => {
  assert.equal(activationEmailFor(space({ createdAt: ago(9), classes: 1, students: 1, enrollments: 1 }), now), null);
  assert.equal(activationEmailFor(space({ createdAt: ago(20), emailsSent: 2, lastEmailAt: ago(10) }), now), null);
  assert.equal(activationEmailFor(space({ createdAt: ago(31) }), now), null);
});

test("3 textos com saudação e nome do espaço; só a pergunta vai sem tela e avisa que é o último", () => {
  const values = { firstName: "Ana", spaceName: "Studio Exemplo", senderName: "Beto" };
  for (const step of ACTIVATION_STEPS) {
    const email = activationEmail(step, values);
    assert.match(email.body, /^Oi, Ana, tudo bem\?/);
    assert.ok((email.subject + email.body).includes("Studio Exemplo") && !/[{}—]/.test(email.subject + email.body));
    assert.equal(email.action === undefined, step === "question");
    assert.equal(email.body.includes("não enviamos mais lembretes"), step === "question");
  }
  assert.match(activationEmail("start", values).body, /Aqui é Beto, do GestaraHub/);
  assert.match(activationEmail("start", { ...values, senderName: null }).body, /Aqui é a equipe do GestaraHub/);
  assert.match(activationEmail("class", { ...values, course: true }).body, /criar o primeiro curso/);
  assert.ok(areaStartsWithCourse("gastronomy", null) && areaStartsWithCourse("custom", "course"));
  assert.ok(!areaStartsWithCourse("dance", null) && !areaStartsWithCourse(null, null));
});

test("quem assina: só nome de pessoa", () => {
  for (const name of ["Marcello", "Ana Lúcia", "D'Ávila", "J. R."]) assert.ok(isValidSenderName(name), name);
  for (const name of ["", "a@b.com", "<b>Ana</b>", "Ana\nBcc: x", "x".repeat(41)]) assert.ok(!isValidSenderName(name), name);
});

test("sem nome, a carta assina só Equipe GestaraHub", () => {
  const letter = (senderName?: string) => renderTeamMessageEmail({ subject: "A", body: "Oi", senderName, supportUrl: "https://x.test" });
  assert.equal(letter().match(/Equipe GestaraHub/g)?.length, 1);
  assert.match(letter("Beto"), /Beto<\/p>[\s\S]*Equipe GestaraHub/);
});

test("carta automática: botão do passo, Fale com a gente e link para não receber, sem protocolo", () => {
  const html = renderTeamMessageEmail({
    subject: "Assunto", body: "Oi", senderName: "Equipe", supportUrl: "https://x.test/dashboard?support=1",
    action: { label: "Cadastrar alunos", url: "https://x.test/clients" }, unsubscribeUrl: "https://x.test/p/dicas/abc",
  });
  assert.ok(html.includes("Cadastrar alunos") && html.includes("https://x.test/p/dicas/abc"));
  assert.ok(html.includes("Fale com a gente") && html.includes("https://x.test/dashboard?support=1"));
  assert.ok(!html.includes("Protocolo"));
});
