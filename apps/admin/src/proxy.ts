import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import {
  AUTH_COOKIE_NAME,
  SESSION_IDLE_SECONDS,
  SESSION_MAX_AGE_SECONDS,
  SESSION_SEEN_COOKIE,
  SESSION_STARTED_COOKIE,
  sessionCookieOptions,
  sessionStartUserId,
  signSessionSeen,
  verifySessionStart,
} from "@/lib/session-token";

/**
 * Primeira barreira: sem cookie de login do painel, tudo vai para /login. A
 * conferencia de verdade (sessao, administrador, tempo, segundo fator) e feita
 * no servidor, em cada pagina e action (`getAdminContext`).
 *
 * Aqui tambem: renova o ultimo uso (12 horas sem uso derrubam a sessao) e o
 * token do Supabase, que pagina nenhuma consegue gravar.
 */
// /api/cron/* se protege sozinho (segredo no cabecalho), sem cookie de login.
const PUBLIC_PATHS = ["/login", "/session/end", "/accept", "/api/cron"];

/** Pre-carregamento de link nao e uso: so a pagina aberta ou a acao feita renovam. */
function isPrefetch(request: NextRequest): boolean {
  const h = request.headers;
  return h.has("next-router-prefetch") || h.get("purpose") === "prefetch" || (h.get("sec-purpose") ?? "").includes("prefetch");
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith("gestara-admin"));
  if (!hasSession && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(`${pathname}${search}`)}`;
    return NextResponse.redirect(url);
  }
  let response = NextResponse.next({ request });
  if (isPublic || isPrefetch(request)) return response;

  const secret = process.env.ADMIN_SESSION_SECRET;
  const startedValue = request.cookies.get(SESSION_STARTED_COOKIE)?.value;
  const userId = sessionStartUserId(startedValue);
  if (!secret || !userId) return response;
  const now = Date.now();
  // So renova sessao que ainda vale; a vencida segue como esta e a pagina manda sair.
  const check = verifySessionStart(secret, userId, startedValue, now, request.cookies.get(SESSION_SEEN_COOKIE)?.value);
  if (!check.ok) return response;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && anonKey) {
    const supabase = createServerClient(url, anonKey, {
      cookieOptions: { name: AUTH_COOKIE_NAME, maxAge: SESSION_MAX_AGE_SECONDS, sameSite: "strict", path: "/" },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          // Token novo vale ja nesta requisicao (a pagina le) e fica no navegador.
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        },
      },
    });
    // Le o token do cookie e, se venceu (1 hora), troca pelo novo.
    await supabase.auth.getSession();
  }
  // O ultimo uso vai so para o navegador: esta requisicao ainda confere o anterior.
  response.cookies.set(SESSION_SEEN_COOKIE, signSessionSeen(secret, userId, now), sessionCookieOptions(SESSION_IDLE_SECONDS));
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
