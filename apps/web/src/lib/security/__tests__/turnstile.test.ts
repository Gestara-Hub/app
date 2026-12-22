import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyCaptcha } from "../turnstile";

vi.mock("@/lib/log", () => ({ logWarn: vi.fn() }));

const reply = (body: Record<string, unknown>, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  process.env.TURNSTILE_SECRET = "segredo-de-teste";
  process.env.TURNSTILE_HOSTNAMES = "gestarahub.com.br, www.gestarahub.com.br";
});

afterEach(() => {
  delete process.env.TURNSTILE_SECRET;
  delete process.env.TURNSTILE_HOSTNAMES;
  vi.unstubAllGlobals();
});

describe("captcha do cadastro", () => {
  it("desligado sem o segredo: passa sem token", async () => {
    delete process.env.TURNSTILE_SECRET;
    expect(await verifyCaptcha(undefined, undefined, "signup")).toBe(true);
  });

  it("aceita só com sucesso, a ação da tela e um domínio da lista; manda o IP", async () => {
    const ok = reply({ success: true, action: "signup", hostname: "gestarahub.com.br" });
    vi.stubGlobal("fetch", ok);
    expect(await verifyCaptcha("token-bom", "200.1.2.3", "signup")).toBe(true);
    const sent = (ok.mock.calls[0] as unknown as [string, { body: URLSearchParams }])[1].body;
    expect(sent.get("remoteip")).toBe("200.1.2.3");
    expect(sent.get("response")).toBe("token-bom");

    vi.stubGlobal("fetch", reply({ success: true, action: "login", hostname: "gestarahub.com.br" }));
    expect(await verifyCaptcha("t", undefined, "signup")).toBe(false);
    vi.stubGlobal("fetch", reply({ success: true, action: "signup", hostname: "outro-site.com" }));
    expect(await verifyCaptcha("t", undefined, "signup")).toBe(false);
    vi.stubGlobal("fetch", reply({ success: false, "error-codes": ["timeout-or-duplicate"] }));
    expect(await verifyCaptcha("t", undefined, "signup")).toBe(false);
  });

  it("recusa sem token, token grande, sem a lista de domínios, Cloudflare com erro ou fora do ar", async () => {
    expect(await verifyCaptcha(undefined, undefined, "signup")).toBe(false);
    expect(await verifyCaptcha("x".repeat(2049), undefined, "signup")).toBe(false);
    process.env.TURNSTILE_HOSTNAMES = " , ";
    expect(await verifyCaptcha("t", undefined, "signup")).toBe(false);
    process.env.TURNSTILE_HOSTNAMES = "gestarahub.com.br";
    vi.stubGlobal("fetch", reply({}, 500));
    expect(await verifyCaptcha("t", undefined, "signup")).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("rede"); }));
    expect(await verifyCaptcha("t", undefined, "signup")).toBe(false);
  });
});
