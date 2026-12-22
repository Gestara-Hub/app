import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

/**
 * Service worker do app (`public/sw.js`, doc technical/10, 20/12/2026): sem
 * rede, qualquer tela vira "Sem internet"; a do dia do evento usa a copia
 * guardada; a API passa direto.
 */
type Listener = (event: unknown) => void;

function loadWorker(fetchImpl: (request: unknown) => Promise<Response>) {
  const listeners: Record<string, Listener> = {};
  const stored = new Map<string, Response>();
  const cache = {
    match: async (key: string) => stored.get(key)?.clone(),
    put: async (key: string, response: Response) => void stored.set(String(key), response),
    keys: async () => [...stored.keys()],
    delete: async (key: string) => stored.delete(key),
  };
  const self = {
    location: { origin: "https://app.test" },
    addEventListener: (type: string, fn: Listener) => (listeners[type] = fn),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
    registration: {},
  };
  const source = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
  runInNewContext(source, { self, caches: { open: async () => cache, keys: async () => [] }, fetch: fetchImpl, Response, URL, Promise });
  const navigate = async (path: string) => {
    let answer: Promise<Response> | undefined;
    listeners.fetch({
      request: { method: "GET", mode: "navigate", url: `https://app.test${path}` },
      preloadResponse: Promise.resolve(undefined),
      respondWith: (p: Promise<Response>) => (answer = p),
    });
    return answer;
  };
  return { navigate, stored };
}

const offline = () => Promise.reject(new TypeError("Failed to fetch"));

describe("service worker do app", () => {
  it("sem rede, a tela vira \"Sem internet\" com \"Tentar de novo\"", async () => {
    const { navigate } = loadWorker(offline);
    const response = (await navigate("/dashboard"))!;
    expect(response.status).toBe(503);
    const html = await response.text();
    expect(html).toContain("Sem internet");
    expect(html).toContain("Tentar de novo");
  });

  it("com rede, a tela vem do servidor", async () => {
    const { navigate } = loadWorker(async () => new Response("painel"));
    expect(await (await navigate("/dashboard"))!.text()).toBe("painel");
  });

  it("a API não passa pelo service worker", async () => {
    const { navigate } = loadWorker(offline);
    expect(await navigate("/api/version")).toBeUndefined();
  });

  it("a tela do dia do evento usa a cópia guardada quando a rede cai", async () => {
    let online = true;
    const { navigate } = loadWorker(async () => (online ? new Response("lista do evento") : offline()));
    await navigate("/events/sessions/s1");
    await new Promise((r) => setTimeout(r, 0));
    online = false;
    expect(await (await navigate("/events/sessions/s1"))!.text()).toBe("lista do evento");
  });
});
