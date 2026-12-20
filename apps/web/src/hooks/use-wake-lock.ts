"use client";

import { useEffect } from "react";

/**
 * Tela sempre acesa enquanto `active` (Wake Lock, doc technical/10, 20/12/2026):
 * chamada de hoje e leitor de ingressos. O sistema solta a trava quando a aba
 * some; ao voltar, pede de novo. Sem suporte (navegador antigo, economia de
 * bateria), nada acontece.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const acquire = async () => {
      if (stopped || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped) void next.release();
        else lock = next;
      } catch {
        // Recusado (bateria fraca, aba em segundo plano): a tela apaga como sempre.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}
