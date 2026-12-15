import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Codigo antes de saque e estorno (07/12/2026, doc technical/25 §9): o
 * servidor so chama o Asaas com o codigo certo.
 */

const getUser = vi.hoisted(() => vi.fn());
const listFactors = vi.hoisted(() => vi.fn());
const challengeAndVerify = vi.hoisted(() => vi.fn());
const verifyEmailCode = vi.hoisted(() => vi.fn());
const checkRateLimit = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser, mfa: { listFactors, challengeAndVerify } } }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock("@/lib/security/rate-limit", () => ({ checkRateLimit }));
vi.mock("../../server/twoFactor", () => ({ verifyEmailCode, issueEmailCode: vi.fn(), discardEmailCode: vi.fn() }));
vi.mock("@/lib/email/ses", () => ({ sendTwoFactorCodeEmail: vi.fn() }));

const { checkMoneyOutCode, moneyOutLabel } = await import("../moneyOutCode");

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1", email: "dono@exemplo.test" } } });
  checkRateLimit.mockResolvedValue(true);
  listFactors.mockResolvedValue({ data: { all: [{ id: "f1", factor_type: "totp", status: "verified" }] } });
});

describe("código para tirar dinheiro", () => {
  it("sem código, não passa", async () => {
    expect(await checkMoneyOutCode(undefined)).toMatch(/Confirme com o código/);
  });

  it("código fora do formato nem consulta", async () => {
    expect(await checkMoneyOutCode({ method: "email", code: "12ab" })).toMatch(/6 números do e-mail/);
    expect(verifyEmailCode).not.toHaveBeenCalled();
  });

  it("e-mail certo passa; errado, vencido e travado explicam", async () => {
    verifyEmailCode.mockResolvedValueOnce("ok");
    expect(await checkMoneyOutCode({ method: "email", code: "123456" })).toBeNull();
    expect(verifyEmailCode).toHaveBeenCalledWith({}, "u1", "money_out", "123456");

    verifyEmailCode.mockResolvedValueOnce("invalid");
    expect(await checkMoneyOutCode({ method: "email", code: "123456" })).toMatch(/Código inválido/);
    verifyEmailCode.mockResolvedValueOnce("expired");
    expect(await checkMoneyOutCode({ method: "email", code: "123456" })).toMatch(/venceu/);
    verifyEmailCode.mockResolvedValueOnce("locked");
    expect(await checkMoneyOutCode({ method: "email", code: "123456" })).toMatch(/Muitas tentativas/);
  });

  it("o código do download tem propósito próprio", async () => {
    verifyEmailCode.mockResolvedValueOnce("ok");
    expect(await checkMoneyOutCode({ method: "email", code: "123456" }, "space_export")).toBeNull();
    expect(verifyEmailCode).toHaveBeenCalledWith({}, "u1", "space_export", "123456");
  });

  it("aplicativo confere no fator verificado", async () => {
    challengeAndVerify.mockResolvedValueOnce({ error: null });
    expect(await checkMoneyOutCode({ method: "app", code: "654321" })).toBeNull();
    expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: "f1", code: "654321" });

    challengeAndVerify.mockResolvedValueOnce({ error: { message: "invalid" } });
    expect(await checkMoneyOutCode({ method: "app", code: "654321" })).toMatch(/Código inválido/);
  });

  it("aplicativo sem fator ligado manda para o e-mail", async () => {
    listFactors.mockResolvedValueOnce({ data: { all: [] } });
    expect(await checkMoneyOutCode({ method: "app", code: "654321" })).toMatch(/Receba o código por e-mail/);
  });

  it("acima do limite de tentativas, recusa sem conferir", async () => {
    checkRateLimit.mockResolvedValueOnce(false);
    expect(await checkMoneyOutCode({ method: "email", code: "123456" })).toMatch(/Muitas tentativas/);
    expect(verifyEmailCode).not.toHaveBeenCalled();
  });

  it("sem sessão, pede para entrar de novo", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null } });
    expect(await checkMoneyOutCode({ method: "email", code: "123456" })).toMatch(/sessão expirou/);
  });

  it("o e-mail diz o que está sendo confirmado", () => {
    expect(moneyOutLabel("transfer", 15_000)).toMatch(/^o saque de R\$\s?150,00$/);
    expect(moneyOutLabel("refund", 990)).toMatch(/^o estorno de R\$\s?9,90$/);
  });
});
