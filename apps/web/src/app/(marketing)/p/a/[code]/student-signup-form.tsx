"use client";

import { useState } from "react";
import Link from "next/link";
import { Controller, FormProvider, useFieldArray, useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import type { PublicStudentSignupView, StudentSignupWho } from "@gestarahub/contracts";
import { isValidCpf } from "@gestarahub/core/payer";
import { isPossiblePhone } from "@gestarahub/core/phone";
import { AddressFields, DateField, InputCpf, InputPhone, InputText } from "@/components/form";
import { useCaptcha } from "@/components/shared/captcha";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { handleFormApiError } from "@/lib/form-errors";
import { STUDENT_SIGNUP_TERMS, studentSignupTermsText } from "@/lib/student-signup-terms";
import { cn } from "@/lib/utils";
import { submitStudentSignupAction } from "./actions";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CAPTCHA_ACTION = "student_signup";

const WHO_OPTIONS: { value: StudentSignupWho; label: string; hint: string }[] = [
  { value: "self", label: "Eu", hint: "Sou maior de 18 anos e vou fazer aula." },
  { value: "dependents", label: "Meu filho ou dependente", hint: "Menores de 18 anos. Dá para cadastrar irmãos juntos." },
  { value: "both", label: "Eu e meu dependente", hint: "Você e os menores pelos quais é responsável." },
];

/** Mesmas regras do servidor (services/clients/studentSignupRules), para o erro aparecer antes de enviar. */
function schemaFor(cpfRequired: boolean) {
  return z
    .object({
      who: z.enum(["self", "dependents", "both"]),
      name: z.string().trim().min(2, "Informe o nome completo."),
      birthDate: z.string().optional(),
      cpf: z.string().optional(),
      phone: z.string().trim(),
      email: z.string().trim().min(1, "Informe o e-mail.").refine((v) => EMAIL_RE.test(v), { message: "Informe um e-mail válido." }),
      relationship: z.string().trim().max(60).optional(),
      dependents: z.array(z.object({ name: z.string().trim(), birthDate: z.string().optional() })),
      withAddress: z.boolean(),
      address: z
        .object({
          postalCode: z.string().optional(),
          street: z.string().optional(),
          number: z.string().optional(),
          complement: z.string().optional(),
          neighborhood: z.string().optional(),
          city: z.string().optional(),
          state: z.string().optional(),
        })
        .optional(),
      acceptTerms: z.boolean().refine((v) => v, { message: "Aceite para concluir o cadastro." }),
      acceptWhatsapp: z.boolean(),
      website: z.string().optional(),
    })
    .superRefine((data, ctx) => {
      const withSelf = data.who !== "dependents";
      const withDependents = data.who !== "self";
      if (!data.phone || !isPossiblePhone(data.phone)) ctx.addIssue({ code: "custom", path: ["phone"], message: "Informe o WhatsApp com DDD." });
      const cpf = (data.cpf ?? "").replace(/\D/g, "");
      if (cpf ? !isValidCpf(cpf) : cpfRequired) {
        ctx.addIssue({ code: "custom", path: ["cpf"], message: cpf ? "Informe um CPF válido." : "Informe o CPF de quem paga." });
      }
      if (withSelf && !data.birthDate) ctx.addIssue({ code: "custom", path: ["birthDate"], message: "Informe a data de nascimento." });
      if (withDependents) {
        data.dependents.forEach((d, i) => {
          if (d.name.length < 2) ctx.addIssue({ code: "custom", path: ["dependents", i, "name"], message: "Informe o nome completo." });
          if (!d.birthDate) ctx.addIssue({ code: "custom", path: ["dependents", i, "birthDate"], message: "Informe a data de nascimento." });
        });
      }
    });
}

type FormValues = z.infer<ReturnType<typeof schemaFor>>;

/** Erro do servidor em `adult.x` vira o campo `x` do formulario. */
function formField(field: string): string {
  return field.startsWith("adult.") ? field.slice("adult.".length) : field;
}

/**
 * Formulario do cadastro pelo link (doc product/34), no padrao dos formularios
 * do sistema. Nada vem preenchido (regra das paginas publicas). O adulto
 * preenche uma vez; cada dependente tem nome e nascimento.
 */
export function StudentSignupForm({ view }: { view: PublicStudentSignupView }) {
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const captcha = useCaptcha(CAPTCHA_ACTION);
  const form = useForm<FormValues>({
    resolver: zodResolver(schemaFor(view.cpfRequired)),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      who: "self",
      name: "",
      birthDate: "",
      cpf: "",
      phone: "",
      email: "",
      relationship: "",
      dependents: [{ name: "", birthDate: "" }],
      withAddress: false,
      address: { postalCode: "", street: "", number: "", complement: "", neighborhood: "", city: "", state: "" },
      acceptTerms: false,
      acceptWhatsapp: false,
      website: "",
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "dependents" });
  const who = useWatch({ control: form.control, name: "who" });
  const withAddress = useWatch({ control: form.control, name: "withAddress" });
  const withSelf = who !== "dependents";
  const withDependents = who !== "self";
  const room = view.maxStudents - (withSelf ? 1 : 0);
  const termsError = form.formState.errors.acceptTerms?.message;
  const pending = form.formState.isSubmitting;

  if (done !== null) {
    return (
      <div className="space-y-3 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
          <CheckCircle2 className="size-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">Cadastro enviado</h2>
          <p className="text-sm text-muted-foreground">
            {done > 1 ? `${done} alunos cadastrados em ${view.organizationName}.` : `Cadastro feito em ${view.organizationName}.`} O espaço
            completa a turma e o plano.
          </p>
        </div>
      </div>
    );
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const address = values.withAddress ? values.address : undefined;
    const response = await submitStudentSignupAction({
      code: view.code,
      who: values.who,
      adult: {
        name: values.name,
        ...(values.who !== "dependents" ? { birthDate: values.birthDate } : {}),
        cpf: values.cpf,
        phone: values.phone,
        email: values.email,
        ...(values.who !== "self" && values.relationship ? { relationship: values.relationship } : {}),
      },
      ...(values.who !== "self" ? { dependents: values.dependents.slice(0, room).map((d) => ({ name: d.name, birthDate: d.birthDate ?? "" })) } : {}),
      ...(address ? { address } : {}),
      acceptTerms: values.acceptTerms,
      acceptWhatsapp: values.acceptWhatsapp,
      captchaToken: await captcha.takeToken(),
      website: values.website,
    });
    if (response.ok) {
      setDone(response.result.created);
      return;
    }
    if (response.fields?.length) {
      const fields = response.fields.map((f) => ({ ...f, field: formField(f.field) }));
      handleFormApiError({ code: "VALIDATION", message: response.error, fields }, form, response.error);
      return;
    }
    setError(response.error);
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium text-foreground">Quem vai fazer aula?</legend>
          <Controller
            control={form.control}
            name="who"
            render={({ field }) => (
              <div role="radiogroup" aria-label="Quem vai fazer aula" className="space-y-2">
                {WHO_OPTIONS.map((option) => {
                  const selected = field.value === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={pending}
                      onClick={() => field.onChange(option.value)}
                      className={cn(
                        "w-full rounded-xl border p-3 text-left transition-colors",
                        selected ? "border-primary bg-primary/5 ring-1 ring-primary/40" : "border-border hover:bg-muted/50",
                      )}
                    >
                      <span className="block text-sm font-medium text-foreground">{option.label}</span>
                      <span className="block text-xs text-muted-foreground">{option.hint}</span>
                    </button>
                  );
                })}
              </div>
            )}
          />
        </fieldset>

        <section className="space-y-4">
          <h2 className="text-base font-semibold text-foreground">
            {who === "self" ? "Seus dados" : who === "dependents" ? "Dados do responsável" : "Seus dados (você é o responsável)"}
          </h2>
          <InputText<FormValues> name="name" label="Nome" placeholder="Informe o nome completo" autoComplete="name" required disabled={pending} />
          {withSelf ? <DateField<FormValues> name="birthDate" label="Data de nascimento" required disabled={pending} /> : null}
          {withDependents ? (
            <InputText<FormValues> name="relationship" label="Parentesco" placeholder="Informe o parentesco com o aluno" disabled={pending} />
          ) : null}
          <InputCpf<FormValues>
            name="cpf"
            label="CPF"
            hint={view.cpfRequired ? "De quem paga as aulas. Usado na cobrança." : "De quem paga as aulas. Opcional."}
            required={view.cpfRequired}
            disabled={pending}
          />
          <InputPhone<FormValues> name="phone" label="WhatsApp" required disabled={pending} />
          <InputText<FormValues> name="email" label="E-mail" type="email" placeholder="Informe o e-mail" autoComplete="email" required disabled={pending} />
        </section>

        {withDependents ? (
          <section className="space-y-4">
            <h2 className="text-base font-semibold text-foreground">{fields.length > 1 ? "Alunos menores" : "Aluno menor"}</h2>
            {fields.slice(0, room).map((item, index) => (
              <div key={item.id} className="space-y-3 rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">Aluno {index + 1}</p>
                  {fields.length > 1 ? (
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover o aluno ${index + 1}`} onClick={() => remove(index)} disabled={pending}>
                      <Trash2 className="size-4" />
                    </Button>
                  ) : null}
                </div>
                <InputText<FormValues>
                  name={`dependents.${index}.name` as FieldPath<FormValues>}
                  label="Nome"
                  placeholder="Informe o nome completo"
                  required
                  disabled={pending}
                />
                <DateField<FormValues> name={`dependents.${index}.birthDate` as FieldPath<FormValues>} label="Data de nascimento" required disabled={pending} />
              </div>
            ))}
            {fields.length < room ? (
              <Button type="button" variant="outline" className="w-full" onClick={() => append({ name: "", birthDate: "" })} disabled={pending}>
                <Plus className="size-4" />
                Adicionar outro aluno
              </Button>
            ) : null}
          </section>
        ) : null}

        <section className="space-y-3">
          <Controller
            control={form.control}
            name="withAddress"
            render={({ field }) =>
              field.value ? (
                <h2 className="text-base font-semibold text-foreground">Endereço</h2>
              ) : (
                <Button type="button" variant="outline" className="w-full" onClick={() => field.onChange(true)} disabled={pending}>
                  <Plus className="size-4" />
                  Adicionar endereço (opcional)
                </Button>
              )
            }
          />
          {withAddress ? <AddressFields<FormValues> prefix="address" disabled={pending} required /> : null}
        </section>

        {/* Campo-armadilha: escondido de quem usa a pagina; robo preenche. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Site
            <input tabIndex={-1} autoComplete="off" {...form.register("website")} />
          </label>
        </div>

        <div
          data-field-error={termsError ? "" : undefined}
          className={cn(
            "space-y-1.5 rounded-lg border p-3 transition-colors",
            termsError ? "border-destructive bg-destructive/5 ring-1 ring-destructive/40" : "border-border/90 bg-muted/30",
          )}
        >
          <div className="flex items-start gap-2.5">
            <Controller
              control={form.control}
              name="acceptTerms"
              render={({ field }) => (
                <Checkbox
                  id="acceptTerms"
                  ref={field.ref}
                  checked={field.value}
                  onCheckedChange={(v) => field.onChange(v === true)}
                  disabled={pending}
                  aria-invalid={termsError ? true : undefined}
                  aria-describedby={termsError ? "acceptTerms-error" : undefined}
                  className={cn("mt-0.5", termsError && "border-destructive")}
                />
              )}
            />
            <div className="space-y-1 text-xs">
              <label htmlFor="acceptTerms" className="cursor-pointer font-medium leading-snug text-foreground">
                {studentSignupTermsText(who)}
              </label>
              <Link href="/privacy" target="_blank" className="block text-[11px] font-medium text-primary hover:underline">
                Ler a Política de Privacidade
              </Link>
            </div>
          </div>
          {termsError ? (
            <p id="acceptTerms-error" role="alert" className="text-xs text-destructive">
              {termsError}
            </p>
          ) : null}
        </div>

        {/* WhatsApp: separado, opcional e desmarcado (o consentimento precisa ser livre). */}
        <div className="flex items-start gap-2.5 rounded-lg border border-border/90 p-3">
          <Controller
            control={form.control}
            name="acceptWhatsapp"
            render={({ field }) => (
              <Checkbox id="acceptWhatsapp" ref={field.ref} checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} disabled={pending} className="mt-0.5" />
            )}
          />
          <label htmlFor="acceptWhatsapp" className="cursor-pointer text-xs leading-snug text-foreground">
            {STUDENT_SIGNUP_TERMS.whatsapp} <span className="text-muted-foreground">Opcional.</span>
          </label>
        </div>

        {captcha.widget}

        {error ? (
          <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Enviando..." : "Enviar cadastro"}
        </Button>
      </form>
    </FormProvider>
  );
}
