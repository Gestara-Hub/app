import type { PlatformSwitchKey } from "@gestarahub/contracts";
import { Clock } from "lucide-react";
import { PLATFORM_PAUSE_COPY } from "@/lib/platform-pause";
import { cn } from "@/lib/utils";

/**
 * Aviso de pausa da plataforma (07/12/2026): visivel, no topo do que parou.
 * Ambar (atencao, nao erro), com o que parou, que volta em breve e o que fazer.
 */
export function PlatformPauseNotice({ switchKey, className }: { switchKey: PlatformSwitchKey; className?: string }) {
  const copy = PLATFORM_PAUSE_COPY[switchKey];
  return (
    <div
      role="status"
      data-testid={`platform-pause-${switchKey}`}
      className={cn("flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4", className)}
    >
      <Clock className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="break-words text-sm font-semibold text-foreground">{copy.title}</p>
        <p className="break-words text-sm text-muted-foreground">{copy.text}</p>
      </div>
    </div>
  );
}
