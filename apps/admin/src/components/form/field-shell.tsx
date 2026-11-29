"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useFormContext } from "react-hook-form";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FieldShellProps {
  id?: string;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  /** Campo com erro mostrado pelo proprio controle (sem `error` aqui): so marca para o foco ao salvar. */
  invalid?: boolean;
  className?: string;
  children: ReactNode;
}

/** Ids do texto de erro/ajuda, para ligar ao controle via aria-describedby. */
export const fieldErrorId = (id: string) => `${id}-error`;
export const fieldHintId = (id: string) => `${id}-hint`;

/** `aria-invalid` e `aria-describedby` do controle (erro tem precedencia sobre a ajuda). */
export function fieldAria(id: string, error?: string, hint?: string) {
  return {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? fieldErrorId(id) : hint ? fieldHintId(id) : undefined,
  } as const;
}

/**
 * Asterisco do campo obrigatorio ("Nome*"): colado no texto, fora do nome
 * acessivel. Dentro de um `Label` (flex com gap), fica no MESMO span do texto:
 * `<Label><span>Nome<RequiredMark /></span></Label>`.
 */
export function RequiredMark() {
  return (
    <span className="ml-0.5 text-destructive" aria-hidden>
      *
    </span>
  );
}

/** O que pode receber o foco dentro do campo (o primeiro da ordem da tela). */
const FOCUSABLE = [
  "input:not([type=hidden]):not([disabled])",
  "textarea:not([disabled])",
  "select:not([disabled])",
  "button:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

/**
 * Casca de campo igual a do app dos clientes: rotulo (+ asterisco se
 * obrigatorio), controle e, embaixo, o erro do schema Zod ou a ajuda.
 */
export function FieldShell({ id, label, hint, error, required, invalid, className, children }: FieldShellProps) {
  const form = useFormContext();
  // Foco no primeiro campo com erro ao salvar (doc 07 §2.10). O RHF ja foca o
  // campo que tem `ref`; isto cobre os controles proprios e garante a ordem da
  // tela: so o primeiro campo com erro do formulario age, e so se o foco ainda
  // nao esta nele.
  const rootRef = useRef<HTMLDivElement>(null);
  const hasError = Boolean(error) || Boolean(invalid);
  const errorRef = useRef(hasError);
  useEffect(() => {
    errorRef.current = hasError;
  }, [hasError]);
  const submitCount = form?.formState?.submitCount ?? 0;
  useEffect(() => {
    if (submitCount === 0 || !errorRef.current) return;
    const root = rootRef.current;
    const formEl = root?.closest("form");
    if (!root || !formEl || formEl.querySelector("[data-field-error]") !== root) return;
    if (document.activeElement && root.contains(document.activeElement)) return;
    root.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [submitCount]);

  return (
    <div ref={rootRef} data-field-error={hasError ? "" : undefined} className={cn("space-y-1.5", className)}>
      {label ? (
        <Label htmlFor={id} className="text-sm">
          <span>
            {label}
            {required ? <RequiredMark /> : null}
          </span>
        </Label>
      ) : null}
      {children}
      {error ? (
        <p id={id ? fieldErrorId(id) : undefined} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={id ? fieldHintId(id) : undefined} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
