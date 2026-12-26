"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatCents, plural } from "@gestarahub/core/format";
import { Card, CardContent } from "@/components/ui/card";
import { PLAN_SETTINGS_HREF } from "@/components/shared/feature-locked";
import { useProImpact } from "../hooks/use-communication";

/**
 * "O Pro trabalhou por voce" (doc product/25, 26/12/2026): no Inicio, so
 * numeros reais do mes, contando so as mensagens automaticas. Numero zerado
 * some; sem mensagem automatica no mes, o cartao some. Sem o automatico (Gratis
 * ou Pro sem o oficial), uma linha com os lembretes que sairiam sozinhos.
 */
export function ProImpactCard({ enabled = true }: { enabled?: boolean }) {
  const { data } = useProImpact(enabled);
  if (!data) return null;

  if (!data.automationOn) {
    if (data.wouldBeAutomatic === 0) return null;
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
        <Sparkles className="size-4 shrink-0 text-primary" aria-hidden />
        <span>
          No Pro, {plural(data.wouldBeAutomatic, "lembrete deste mês teria saído sozinho", "lembretes deste mês teriam saído sozinhos")}.
        </span>
        <Link href={PLAN_SETTINGS_HREF} className="font-medium text-primary hover:underline">
          Ver Plano Profissional
        </Link>
      </p>
    );
  }

  if (data.automaticMessages === 0) return null;
  const monthName = format(parseISO(`${data.month}-01`), "MMMM", { locale: ptBR });
  const items = [
    { value: String(data.automaticMessages), label: data.automaticMessages === 1 ? "mensagem automática" : "mensagens automáticas", show: true },
    { value: formatCents(data.recoveredAmountCents), label: "recebidos depois do lembrete", show: data.recoveredAmountCents > 0 },
    { value: String(data.studentsBack), label: data.studentsBack === 1 ? "aluno voltou às aulas" : "alunos voltaram às aulas", show: data.studentsBack > 0 },
    { value: String(data.packagesRenewed), label: data.packagesRenewed === 1 ? "pacote renovado" : "pacotes renovados", show: data.packagesRenewed > 0 },
  ].filter((i) => i.show);

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Sparkles className="size-4 text-primary" aria-hidden />
            O Pro trabalhou por você em {monthName}
          </h2>
          <Link href="/communication?tab=history" className="shrink-0 text-sm font-medium text-primary hover:underline">
            Ver mensagens ›
          </Link>
        </div>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {items.map((item) => (
            <div key={item.label} className="min-w-0">
              <dt className="sr-only">{item.label}</dt>
              <dd className="text-lg font-semibold text-foreground">{item.value}</dd>
              <dd className="min-w-0 break-words text-xs text-muted-foreground">{item.label}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
