"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Captcha invisivel do cadastro (Cloudflare Turnstile, 22/12/2026). So aparece
 * um quadro quando a Cloudflare desconfia; para quase todo mundo nao aparece
 * nada. Sem `NEXT_PUBLIC_TURNSTILE_SITE_KEY` fica desligado (o servidor tambem).
 * Cada token vale uma vez: `takeToken` entrega e ja pede outro.
 */
type Turnstile = {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const WAIT_MS = 15_000;

let scriptPromise: Promise<Turnstile | undefined> | null = null;

function loadTurnstile(): Promise<Turnstile | undefined> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      scriptPromise = null;
      resolve(undefined);
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/** `action`: a acao da tela, conferida no servidor (ex.: "signup"). */
export function useCaptcha(action: string) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const waiters = useRef<((value: string | undefined) => void)[]>([]);

  const settle = useCallback((value: string | undefined) => {
    const pending = waiters.current;
    waiters.current = [];
    pending.forEach((resolve) => resolve(value));
  }, []);

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;
    void loadTurnstile().then((turnstile) => {
      if (cancelled || !turnstile || !containerRef.current || widgetId.current) return;
      widgetId.current = turnstile.render(containerRef.current, {
        sitekey: SITE_KEY,
        action,
        appearance: "interaction-only",
        // Ocupa a largura do formulario, alinhado aos campos (minimo 300px).
        size: "flexible",
        language: "pt-br",
        callback: (value: string) => {
          token.current = value;
          settle(value);
        },
        "expired-callback": () => {
          token.current = null;
        },
        // Erro da Cloudflare: segue sem token e o servidor decide.
        "error-callback": () => settle(undefined),
      });
    });
    return () => {
      cancelled = true;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [settle, action]);

  /** Token para um envio; pede outro para o proximo. Desligado: `undefined`. */
  const takeToken = useCallback(async (): Promise<string | undefined> => {
    if (!SITE_KEY) return undefined;
    const value =
      token.current ??
      (await new Promise<string | undefined>((resolve) => {
        waiters.current.push(resolve);
        setTimeout(() => resolve(undefined), WAIT_MS);
      }));
    token.current = null;
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
    return value;
  }, []);

  const widget = SITE_KEY ? <div ref={containerRef} className="w-full empty:hidden [&_iframe]:w-full" /> : null;
  return { widget, takeToken };
}
