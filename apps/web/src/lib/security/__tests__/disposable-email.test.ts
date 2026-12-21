import { describe, expect, it, vi } from "vitest";

const dnsMock = vi.hoisted(() => ({ resolveMx: vi.fn(), resolve: vi.fn() }));
vi.mock("node:dns", () => ({ promises: dnsMock }));

const { DISPOSABLE_EMAIL_MESSAGE, disposableEmailError, isListedDisposable, mxVerdict } = await import("../disposable-email");

const missing = () => Object.assign(new Error("not found"), { code: "ENOTFOUND" });

describe("e-mail temporário (22/12/2026)", () => {
  it("domínio da lista e subdomínio dele são recusados", async () => {
    expect(await isListedDisposable("guerrillamailblock.com")).toBe(true);
    expect(await isListedDisposable("caixa.mailinator.com")).toBe(true);
    expect(await disposableEmailError("teste@guerrillamailblock.com", { checkMx: false })).toBe(DISPOSABLE_EMAIL_MESSAGE);
  });

  it("provedores comuns passam", async () => {
    for (const domain of ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com.br", "uol.com.br", "icloud.com", "proton.me"]) {
      expect(await isListedDisposable(domain)).toBe(false);
    }
  });

  it("servidor de e-mail de um serviço temporário entrega o domínio novo", async () => {
    dnsMock.resolveMx.mockResolvedValueOnce([{ exchange: "mail.guerrillamail.com", priority: 0 }]);
    expect(await mxVerdict("dominio-novo-1.com")).toBe("disposable");
  });

  it("domínio que não recebe e-mail (MX nulo ou inexistente)", async () => {
    dnsMock.resolveMx.mockResolvedValueOnce([{ exchange: "", priority: 0 }]);
    expect(await mxVerdict("dominio-novo-2.com")).toBe("no_mail");
    dnsMock.resolveMx.mockRejectedValueOnce(missing());
    dnsMock.resolve.mockRejectedValueOnce(missing());
    expect(await mxVerdict("dominio-novo-3.com")).toBe("no_mail");
  });

  it("falha do DNS deixa passar", async () => {
    dnsMock.resolveMx.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "ESERVFAIL" }));
    expect(await mxVerdict("dominio-novo-4.com")).toBe("unknown");
    dnsMock.resolveMx.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "ESERVFAIL" }));
    expect(await disposableEmailError("ana@dominio-novo-5.com", { checkMx: true })).toBeNull();
  });

  it("domínio comum com servidor próprio passa", async () => {
    dnsMock.resolveMx.mockResolvedValueOnce([{ exchange: "aspmx.l.google.com", priority: 1 }]);
    expect(await disposableEmailError("ana@academia-real.com.br", { checkMx: true })).toBeNull();
  });
});
