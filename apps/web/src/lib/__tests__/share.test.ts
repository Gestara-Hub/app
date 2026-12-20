import { afterEach, describe, expect, it, vi } from "vitest";
import { canShareNatively, loadShareFile, shareNatively } from "@/lib/share";

/** Compartilhar pelo menu do celular (doc technical/10, 20/12/2026). */
afterEach(() => {
  vi.unstubAllGlobals();
});

const abort = () => new DOMException("fechou", "AbortError");

describe("shareNatively", () => {
  it("sem o menu do aparelho, não compartilha", async () => {
    vi.stubGlobal("navigator", {});
    expect(canShareNatively()).toBe(false);
    expect(await shareNatively({ url: "https://x.test/p/1" })).toBe("failed");
  });

  it("manda o link; fechar o menu não é erro", async () => {
    const share = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(abort()).mockRejectedValueOnce(new Error("negado"));
    vi.stubGlobal("navigator", { share });
    const content = { title: "Link de pagamento", url: "https://x.test/p/1" };
    expect(await shareNatively(content)).toBe("shared");
    expect(share).toHaveBeenCalledWith(content);
    expect(await shareNatively(content)).toBe("cancelled");
    expect(await shareNatively(content)).toBe("failed");
  });

  it("com arquivo, manda o arquivo no lugar do link", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    const file = new File(["x"], "ingresso.png", { type: "image/png" });
    await shareNatively({ title: "Ingresso", text: "Meu ingresso.", url: "https://x.test/p/i/1" }, file);
    expect(share).toHaveBeenCalledWith({ files: [file], title: "Ingresso", text: "Meu ingresso." });
  });
});

describe("loadShareFile", () => {
  const file = { url: "/p/i/1/image", name: "ingresso.png", type: "image/png" };

  it("só devolve o arquivo quando o aparelho aceita compartilhar arquivo", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("png")));
    vi.stubGlobal("navigator", { canShare: () => true });
    expect((await loadShareFile(file))?.name).toBe("ingresso.png");
    vi.stubGlobal("navigator", { canShare: () => false });
    expect(await loadShareFile(file)).toBeNull();
  });

  it("arquivo que não veio (erro do servidor) fica de fora", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 404 })));
    vi.stubGlobal("navigator", { canShare: () => true });
    expect(await loadShareFile(file)).toBeNull();
  });
});
