"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { submitSatisfactionAnswerAction } from "./actions";

const SCORES = Array.from({ length: 11 }, (_, i) => i);
const COMMENT_MAX = 1000;

/** Nota de 0 a 10 e um comentario opcional (doc product/37). */
export function SatisfactionSurveyForm({ code, spaceName }: { code: string; spaceName: string }) {
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    if (score === null) {
      setError("Escolha uma nota de 0 a 10.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await submitSatisfactionAnswerAction({ code, score, comment: comment.trim() || undefined });
    setPending(false);
    if (result.ok) setDone(true);
    else setError(result.error);
  }

  if (done) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-foreground">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden />
        <p>Obrigado pela resposta! Ela ajuda a equipe a melhorar.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-foreground">
          De 0 a 10, quanto você indicaria {spaceName} a um amigo?*
        </legend>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-11" role="radiogroup" aria-label="Nota de 0 a 10">
          {SCORES.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={score === n}
              onClick={() => {
                setScore(n);
                setError(null);
              }}
              className={cn(
                "flex h-10 items-center justify-center rounded-lg border text-sm font-medium transition-colors",
                score === n
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Não indicaria</span>
          <span>Indicaria com certeza</span>
        </div>
      </fieldset>

      <div className="space-y-2">
        <label htmlFor="survey-comment" className="text-sm font-medium text-foreground">
          O que podemos melhorar?
        </label>
        <Textarea
          id="survey-comment"
          value={comment}
          maxLength={COMMENT_MAX}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Conte o que achou (opcional)"
          className="min-h-24 text-base md:text-sm"
        />
      </div>

      <p className="text-xs text-muted-foreground">Sua resposta vai para a equipe de {spaceName}.</p>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Button type="button" className="w-full" onClick={submit} disabled={pending}>
        {pending ? "Enviando..." : "Enviar resposta"}
      </Button>
    </div>
  );
}
