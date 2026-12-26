import type { StudentRiskView } from "@gestarahub/contracts";

/** "Sumiu há 23 dias · pagamento atrasado": os motivos numa linha. */
export function riskReasonsText(view: Pick<StudentRiskView, "signals" | "daysAway">): string {
  return view.signals
    .map((s) => {
      if (s === "missing") return view.daysAway !== undefined ? `sumiu há ${view.daysAway} dias` : "sumiu das aulas";
      if (s === "attendance_drop") return "frequência caiu";
      if (s === "absence_streak") return "faltas seguidas";
      if (s === "overdue") return "pagamento atrasado";
      return "pacote acabou sem renovar";
    })
    .join(" · ")
    .replace(/^./, (c) => c.toUpperCase());
}
