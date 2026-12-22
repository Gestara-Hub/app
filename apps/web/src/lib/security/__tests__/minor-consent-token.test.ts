import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signMinorConsentToken, verifyMinorConsentToken } from "../minor-consent-token";

beforeEach(() => {
  process.env.PUBLIC_LINK_SECRET = "segredo-de-teste";
});
afterEach(() => {
  delete process.env.PUBLIC_LINK_SECRET;
});

describe("código do link do responsável", () => {
  const now = Date.UTC(2026, 11, 22);

  it("vale 30 dias para o aluno do código", () => {
    const token = signMinorConsentToken("cli-123", now);
    expect(verifyMinorConsentToken(token, now)).toEqual({ ok: true, studentId: "cli-123" });
    expect(verifyMinorConsentToken(token, now + 29 * 86_400_000)).toEqual({ ok: true, studentId: "cli-123" });
    expect(verifyMinorConsentToken(token, now + 31 * 86_400_000)).toEqual({ ok: false, reason: "expired" });
  });

  it("recusa id sozinho, aluno trocado, prazo esticado e outro segredo", () => {
    const token = signMinorConsentToken("cli-123", now);
    const [, expires, sig] = token.split(".");
    expect(verifyMinorConsentToken("cli-123", now).ok).toBe(false);
    expect(verifyMinorConsentToken(`cli-999.${expires}.${sig}`, now).ok).toBe(false);
    expect(verifyMinorConsentToken(`cli-123.${(parseInt(expires, 36) + 999_999).toString(36)}.${sig}`, now).ok).toBe(false);
    process.env.PUBLIC_LINK_SECRET = "outro";
    expect(verifyMinorConsentToken(token, now).ok).toBe(false);
    expect(verifyMinorConsentToken(undefined, now).ok).toBe(false);
  });
});
