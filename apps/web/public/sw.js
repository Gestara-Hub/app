/*
 * Service worker do app (doc technical/10). Nasceu para a leitura de ingressos
 * sem internet (doc product/29, 12/11/2026, antes `checkin-sw.js`) e desde
 * 20/12/2026 tambem mostra a tela "Sem internet" no lugar da do navegador.
 * O navegador aceita um service worker so por endereco, por isso os dois juntos.
 *  - Tela do dia do evento (/events/sessions/...): rede primeiro, a copia
 *    guardada so quando a rede falha.
 *  - Qualquer outra tela: rede; sem rede, a tela "Sem internet" montada aqui
 *    mesmo (nada guardado, sem dado de ninguem).
 *  - Arquivos do app (/_next/static/...) que o servidor marca como "immutable"
 *    (producao: o nome muda a cada versao). Em desenvolvimento o servidor manda
 *    "no-cache" e o nome NAO muda com o codigo: guardar fazia o navegador usar
 *    JS e CSS velhos e recarregar sem parar (12/11/2026). Esses passam direto.
 *    A copia guarda no maximo MAX_STATIC arquivos (os mais antigos saem).
 * O resto passa direto, como sem service worker.
 */
const PAGES = "checkin-pages-v2";
const STATIC = "checkin-static-v2";
const KEEP = [PAGES, STATIC];
const MAX_STATIC = 400;

self.addEventListener("install", () => self.skipWaiting());
// Versao nova: apaga os caches antigos (o v1 guardava arquivos de desenvolvimento).
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("checkin-") && !KEEP.includes(key)).map((key) => caches.delete(key))))
      .then(() => self.registration.navigationPreload?.enable())
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && url.pathname.startsWith("/events/sessions/")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(PAGES).then((cache) => cache.put(url.pathname, copy));
          }
          return response;
        })
        .catch(() => caches.open(PAGES).then((cache) => cache.match(url.pathname)).then((hit) => hit || Response.error())),
    );
    return;
  }

  // Outras telas: rede (a pedida junto com o service worker, quando houver);
  // sem rede, a tela "Sem internet". A API e os arquivos passam direto.
  if (request.mode === "navigate" && !url.pathname.startsWith("/api/")) {
    event.respondWith(
      Promise.resolve(event.preloadResponse)
        .then((preloaded) => preloaded || fetch(request))
        .catch(() => offlinePage()),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC).then((cache) =>
        cache.match(request).then(
          (hit) =>
            hit ||
            fetch(request).then((response) => {
              const immutable = /immutable/i.test(response.headers.get("cache-control") || "");
              if (response.ok && immutable) cache.put(request, response.clone()).then(() => trimStatic(cache));
              return response;
            }),
        ),
      ),
    );
  }
});

/** Tira os arquivos mais antigos (as chaves vem na ordem em que entraram). */
async function trimStatic(cache) {
  const keys = await cache.keys();
  const extra = keys.length - MAX_STATIC;
  for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
}

/**
 * Tela "Sem internet": pagina inteira daqui mesmo (sem arquivo guardado), no
 * tema do aparelho, com a marca e "Tentar de novo". Volta sozinha quando a
 * conexao volta.
 */
function offlinePage() {
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#18181B">
<title>Sem internet · GestaraHub</title>
<style>
  :root { color-scheme: light dark; --bg: #ffffff; --fg: #18181b; --muted: #71717a; --border: #e4e4e7; }
  @media (prefers-color-scheme: dark) { :root { --bg: #18181b; --fg: #fafafa; --muted: #a1a1aa; --border: #3f3f46; } }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100dvh; display: flex; align-items: center; justify-content: center; padding: 24px;
    background: var(--bg); color: var(--fg); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 320px; text-align: center; }
  svg { width: 48px; height: 48px; color: var(--muted); }
  h1 { margin: 16px 0 4px; font-size: 20px; font-weight: 600; }
  p { margin: 0 0 24px; color: var(--muted); font-size: 14px; }
  button { height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid var(--border); background: var(--fg); color: var(--bg);
    font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; }
</style>
</head>
<body>
<main>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2-1.43"/><path d="M2 8.82a15 15 0 0 1 4.18-2.65"/><path d="M22 8.82a15 15 0 0 0-11.29-3.76"/><path d="m2 2 20 20"/>
  </svg>
  <h1>Sem internet</h1>
  <p>Confira o Wi-Fi ou os dados móveis. A tela volta sozinha quando a conexão voltar.</p>
  <button type="button" onclick="location.reload()">Tentar de novo</button>
</main>
<script>addEventListener("online", () => location.reload());</script>
</body>
</html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
