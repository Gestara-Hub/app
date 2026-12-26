"use client";

import type { StudentRiskView } from "@gestarahub/contracts";
import { Badge } from "@/components/ui/badge";
import { riskReasonsText } from "@/lib/student-risk";

/**
 * Selo "Em risco" (doc product/35, Pro): 2 sinais ou mais, ou sumiu. Os
 * motivos aparecem ao passar o mouse e no leitor de tela.
 */
export function RiskBadge({ risk }: { risk: StudentRiskView | undefined }) {
  if (!risk) return null;
  const reasons = riskReasonsText(risk);
  return (
    <Badge
      variant="outline"
      className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
      title={reasons}
      aria-label={`Em risco: ${reasons}`}
    >
      Em risco
    </Badge>
  );
}
