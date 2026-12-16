import assert from "node:assert/strict";
import { test } from "node:test";
import { INTERNAL_EMAIL_KINDS, emailKindLabel, emailLogEntry, maskEmailAddress } from "../src/email-log.ts";

test("envio aceito guarda o id do SES, o espaço e o endereço", () => {
  assert.deepEqual(
    emailLogEntry({ kind: "welcome", toEmail: " dona@studio.test ", subject: "Boas-vindas", organizationId: "org-1" }, { ok: true, messageId: "ses-1" }),
    { organizationId: "org-1", kind: "welcome", toEmail: "dona@studio.test", subject: "Boas-vindas", status: "sent", error: null, sesMessageId: "ses-1" },
  );
});

test("falha guarda o motivo, sem id nem espaço inventado", () => {
  const entry = emailLogEntry({ kind: "signup_link", toEmail: "a@b.test", subject: "Cadastro" }, { ok: false, status: 400, error: "x".repeat(900) });
  assert.equal(entry.status, "failed");
  assert.equal(entry.organizationId, null);
  assert.equal(entry.sesMessageId, null);
  assert.equal(entry.error?.length, 500);
  assert.match(emailLogEntry({ kind: "signup_link", toEmail: "a@b.test", subject: "x" }, { ok: false, error: "tempo esgotado" }).error ?? "", /^rede: /);
});

test("ingresso de evento: o endereço sai mascarado, também no erro", () => {
  const entry = emailLogEntry({ kind: "event_ticket", toEmail: "aluna.silva@gmail.com", subject: "Seu ingresso" }, { ok: false, status: 400, error: "Email address is not verified: aluna.silva@gmail.com" });
  assert.equal(entry.toEmail, "al***@gmail.com");
  assert.ok(!entry.error?.includes("aluna.silva"));
});

test("máscara de endereço curto ou inválido", () => {
  assert.equal(maskEmailAddress("ab@x.test"), "a***@x.test");
  assert.equal(maskEmailAddress("sem-arroba"), "***");
});

test("tipos da equipe ficam fora da aba do espaço", () => {
  assert.ok(INTERNAL_EMAIL_KINDS.includes("support_notice"));
  assert.ok(!INTERNAL_EMAIL_KINDS.includes("welcome"));
  assert.equal(emailKindLabel("tipo_antigo"), "tipo_antigo");
});
