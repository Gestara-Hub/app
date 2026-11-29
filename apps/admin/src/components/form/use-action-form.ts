"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type DefaultValues, type FieldValues, type Path, type UseFormReturn } from "react-hook-form";
import type { z } from "zod";

/** Resposta padrao das server actions do painel. */
export interface ActionState {
  ok?: boolean;
  error?: string;
  /** Campo do formulario a que o erro pertence: aparece abaixo dele, com foco (doc 07 §2.10). */
  field?: string;
  message?: string;
}

export type ServerAction<State extends ActionState> = (prev: State, formData: FormData) => Promise<State>;

/** Valores do formulario como a server action espera: texto, lista (varias entradas de mesmo nome) e checkbox ("1"). */
export function toFormData(values: Record<string, unknown>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) for (const item of value) data.append(key, String(item));
    else if (typeof value === "boolean") {
      if (value) data.set(key, "1");
    } else data.set(key, String(value));
  }
  return data;
}

interface Options<S extends z.ZodType<FieldValues, FieldValues>, State extends ActionState> {
  schema: S;
  defaultValues: DefaultValues<z.input<S>>;
  action: ServerAction<State>;
  /** Limpa o formulario depois de um envio com sucesso (notas, respostas, novos cadastros). */
  resetOnSuccess?: boolean;
  /** Chamado depois de um envio com sucesso (ex.: fechar a gaveta do formulario e avisar por toast). */
  onSuccess?: (state: State) => void;
}

export interface ActionForm<S extends z.ZodType<FieldValues, FieldValues>, State extends ActionState> {
  form: UseFormReturn<z.input<S>, unknown, z.output<S>>;
  state: State;
  pending: boolean;
  /** `onSubmit` do <form>: valida no navegador (Zod) e so entao chama a server action, que valida de novo. */
  submit: (action?: ServerAction<State>) => (event?: React.BaseSyntheticEvent) => Promise<void>;
}

/**
 * Formulario do painel: React Hook Form + Zod (o mesmo padrao do app dos
 * clientes) em cima das server actions. O navegador mostra o erro por campo na
 * hora; a action continua sendo a autoridade (valida de novo e e quem grava).
 */
export function useActionForm<S extends z.ZodType<FieldValues, FieldValues>, State extends ActionState = ActionState>({
  schema,
  defaultValues,
  action,
  resetOnSuccess,
  onSuccess,
}: Options<S, State>): ActionForm<S, State> {
  const form = useForm<z.input<S>, unknown, z.output<S>>({ resolver: zodResolver(schema), defaultValues, mode: "onSubmit" });
  const [state, setState] = useState<State>({} as State);
  const [pending, startTransition] = useTransition();

  const submit = (override?: ServerAction<State>) =>
    form.handleSubmit(
      () =>
        new Promise<void>((resolve, reject) => {
          startTransition(async () => {
            try {
              const values = form.getValues() as Record<string, unknown>;
              const result = await (override ?? action)(state, toFormData(values));
              // Erro de um campo do formulario fica abaixo dele e recebe o foco;
              // so o erro sem campo (ou de campo que a tela nao tem) fica no fim.
              if (result.error && result.field && result.field in values) {
                form.setError(result.field as Path<z.input<S>>, { type: "server", message: result.error }, { shouldFocus: true });
                setState({ ...result, error: undefined });
              } else setState(result);
              if (result.ok && resetOnSuccess) form.reset();
              if (result.ok) onSuccess?.(result);
              resolve();
            } catch (error) {
              reject(error);
            }
          });
        }),
    );

  return { form, state, pending, submit };
}
