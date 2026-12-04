"use client";

import { ASAAS_SUPPORT, AsaasSeal } from "@/components/shared/asaas-seal";
import { ASAAS_LEGAL_NAME, COMPANY_CNPJ, COMPANY_NAME } from "@/config/site";

import { useEffect, useState, type ReactNode } from "react";
import { useForm, useWatch, FormProvider, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "@/lib/toast";
import {
  CreditCard,
  FileText,
  Info,
  QrCode,
  Receipt,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import type { Organization } from "@gestarahub/contracts";
import {
  AddressFields,
  DateField,
  InputCurrency,
  InputText,
  InputPhone,
  SelectField,
  DialogFormFooter,
  FieldShell,
  fieldAria,
} from "@/components/form";
import { useUnit } from "@/features/settings";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  ASAAS_FEES,
  PLATFORM_FEE_RULES,
  pixWithdrawalRuleText,
  platformFeePercentText,
  platformFeeRuleText,
  platformSplitCents,
} from "@gestarahub/core/payment-fees";

import { formatCents } from "@gestarahub/core/format";
import { isValidCpfOrCnpj } from "@gestarahub/core/payer";
import { PERSON_ACCOUNT_NOTICE, showsPersonAccountNotice } from "../account-notice";
import { useSetupGatewaySubaccount } from "../hooks/use-online-payments";
import { useSubscriptionTier } from "@/features/auth";
import { FINANCE_EMAIL_HINT, NEW_ASAAS_ACCOUNT_NOTICE, announceAsaasAccess } from "./asaas-access-guide";
import { todayISO } from "@gestarahub/core/date";

/**
 * Taxa do GestaraHub no contrato (26/11/2026, doc 13): percentual com minimo e
 * teto, lida da regra do core para o texto nunca divergir do que e cobrado.
 */
const feeClause = (tier: "free" | "pro") => {
  const rule = PLATFORM_FEE_RULES[tier];
  return `${String(rule.percent).replace(".", ",")}% do valor de cada cobrança liquidada, com mínimo de ${formatCents(rule.minCents)} e máximo de ${formatCents(rule.maxCents)}`;
};
// Exemplo do contrato: mensalidade de R$ 150,00 via Pix no Grátis, tarifa cheia do parceiro.
const EXAMPLE_CENTS = 15000;
const EXAMPLE_PLATFORM_CENTS = platformSplitCents("free", EXAMPLE_CENTS);
const EXAMPLE_NET_CENTS = EXAMPLE_CENTS - ASAAS_FEES.pix.fixedCents - EXAMPLE_PLATFORM_CENTS;

function maskCpfCnpj(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return digits
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

const isCpf = (value: string) => value.replace(/\D/g, "").length === 11;

// O Asaas exige (POST /v3/accounts): nome, e-mail, CPF/CNPJ, celular, renda ou
// faturamento mensal e endereco (rua, numero, bairro, CEP); data de nascimento
// so para CPF e tipo de empresa so para CNPJ.
const schema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Informe a razão social ou nome do responsável."),
    email: z.string().trim().email("Informe um e-mail financeiro válido."),
    cpfCnpj: z
      .string()
      .trim()
      .refine((val) => isValidCpfOrCnpj(val), "Informe um CPF ou CNPJ válido. Confira os números."),
    birthDate: z.string().optional(),
    companyType: z.enum(["MEI", "LIMITED", "INDIVIDUAL", "ASSOCIATION"]).optional(),
    mobilePhone: z.string().trim().min(8, "Informe o telefone com DDD."),
    incomeValueCents: z.number().int().min(100, "Informe o valor mensal aproximado."),
    address: z.object({
      postalCode: z
        .string()
        .trim()
        .refine((v) => v.replace(/\D/g, "").length === 8, "Informe o CEP."),
      street: z.string().trim().min(1, "Informe a rua."),
      number: z.string().trim().min(1, "Informe o número."),
      complement: z.string().trim().optional(),
      neighborhood: z.string().trim().min(1, "Informe o bairro."),
      city: z.string().trim().optional(),
      state: z.string().trim().optional(),
    }),
    termsAccepted: z.boolean().refine((val) => val === true, {
      message:
        "Você deve ler e aceitar os termos da conta de recebimento para continuar.",
    }),
  })
  .superRefine((data, ctx) => {
    if (isCpf(data.cpfCnpj)) {
      const birth = data.birthDate ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) {
        ctx.addIssue({ code: "custom", path: ["birthDate"], message: "Informe a data de nascimento." });
      } else if (birth > todayISO()) {
        ctx.addIssue({ code: "custom", path: ["birthDate"], message: "A data não pode ser no futuro." });
      }
    } else if (data.cpfCnpj.replace(/\D/g, "").length === 14 && !data.companyType) {
      ctx.addIssue({ code: "custom", path: ["companyType"], message: "Selecione o tipo de empresa." });
    }
  });

type FormValues = z.infer<typeof schema>;

/** Campos do endereco do cadastro (o `AddressFields` com prefixo "address"). */
const ADDRESS_FIELDS = ["postalCode", "street", "number", "complement", "neighborhood", "city", "state"] as const;

interface ActivateSubaccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organization: Organization;
}

export function ActivateSubaccountDialog({
  open,
  onOpenChange,
  organization,
}: ActivateSubaccountDialogProps) {
  const [showLegalTerms, setShowLegalTerms] = useState(false);
  const setup = useSetupGatewaySubaccount();
  // Abrir a conta no Asaas pode levar ate 2 minutos (25/11/2026): passados 5 s,
  // o aviso pede para nao fechar a tela (a pessoa achava que tinha travado).
  const [slowFlag, setSlowFlag] = useState(false);
  useEffect(() => {
    if (!setup.isPending) return;
    const timer = setTimeout(() => setSlowFlag(true), 5_000);
    return () => {
      clearTimeout(timer);
      setSlowFlag(false);
    };
  }, [setup.isPending]);
  const slow = setup.isPending && slowFlag;
  const { data: unit } = useUnit();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: organization.name || "",
      email: "",
      cpfCnpj: "",
      birthDate: "",
      companyType: "LIMITED",
      mobilePhone: "",
      incomeValueCents: 0,
      address: {
        postalCode: "",
        street: "",
        number: "",
        complement: "",
        neighborhood: "",
        city: "",
        state: "",
      },
      termsAccepted: false,
    },
  });

  // Endereco da unidade (Configuracoes) ja preenche o do cadastro, se a pessoa
  // ainda nao mexeu nele.
  // Endereco antigo em texto livre nao serve: so o estruturado preenche.
  const unitAddress = typeof unit?.address === "object" ? unit.address : undefined;
  useEffect(() => {
    if (!unitAddress || form.getFieldState("address").isDirty) return;
    // O formulario existe antes da gaveta abrir (campos nao montados) e o
    // resetField so age em campo registrado: registra cada campo antes
    // (13/11/2026; sem isso o endereco quase nunca vinha preenchido).
    for (const field of ADDRESS_FIELDS) form.register(`address.${field}`);
    form.resetField("address", {
      defaultValue: {
        postalCode: unitAddress.postalCode ?? "",
        street: unitAddress.street ?? "",
        number: unitAddress.number ?? "",
        complement: unitAddress.complement ?? "",
        neighborhood: unitAddress.neighborhood ?? "",
        city: unitAddress.city ?? "",
        state: unitAddress.state ?? "",
      },
    });
  }, [unitAddress, form]);

  const cpfCnpjValue = useWatch({ control: form.control, name: "cpfCnpj" });
  const personKind =
    cpfCnpjValue.replace(/\D/g, "").length === 14 ? "company" : isCpf(cpfCnpjValue) ? "person" : null;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const res = await setup.mutateAsync({
        organizationId: organization.id,
        name: values.name,
        email: values.email,
        cpfCnpj: values.cpfCnpj,
        birthDate: isCpf(values.cpfCnpj) ? values.birthDate : undefined,
        companyType: isCpf(values.cpfCnpj) ? undefined : values.companyType,
        mobilePhone: values.mobilePhone,
        incomeValue: values.incomeValueCents / 100,
        address: values.address.street,
        addressNumber: values.address.number,
        complement: values.address.complement || undefined,
        province: values.address.neighborhood,
        postalCode: values.address.postalCode,
      });

      if (!res.success) {
        const message = res.error || "Não foi possível ativar a conta.";
        // Erro que fala de um campo vai para o campo, com foco (o servidor ja devolve uma mensagem neutra).
        const field = res.field;
        if (field) {
          form.setError(field, { type: "server", message });
          requestAnimationFrame(() => form.setFocus(field));
        } else {
          toast.error(message);
        }
        return;
      }

      toast.success("Conta de recebimentos ativada com sucesso!");
      onOpenChange(false);
      // Passos de acesso ao Asaas (o pedido de proteger o acesso vem ao fechar).
      announceAsaasAccess(values.email.trim());
    } catch {
      toast.error("Erro inesperado ao ativar a conta de recebimentos.");
    }
  });

  // Aceite pendente ao enviar: caixa e cartao em vermelho, como no aviso dos termos.
  const termsError = Boolean(form.formState.errors.termsAccepted);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-lg"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
            <div className="flex items-center gap-2">
              <div className="rounded-full bg-primary/10 p-2 text-primary">
                <ShieldCheck className="size-5" />
              </div>
              <div>
                <SheetTitle className="text-lg font-semibold text-foreground">Ativar conta de recebimento</SheetTitle>
                <SheetDescription className="text-sm text-muted-foreground">
                  Receba pagamentos com Pix e links, com baixa automática, numa conta do Asaas em seu nome.
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          <FormProvider {...form}>
            <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <DialogBody className="space-y-4">
                <p className="flex items-start gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs text-foreground">
                  <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{NEW_ASAAS_ACCOUNT_NOTICE}</span>
                </p>
                <InputText<FormValues>
                  name="name"
                  label="Razão Social ou Nome do Titular"
                  required
                  disabled={setup.isPending}
                />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Controller
                    control={form.control}
                    name="cpfCnpj"
                    render={({ field, fieldState }) => (
                      <FieldShell
                        id="cpfCnpj"
                        label="CPF ou CNPJ"
                        error={fieldState.error?.message}
                        required
                      >
                        <Input
                          id="cpfCnpj"
                          // ref e onBlur do RHF: erro ao enviar leva o foco para ca, como nos outros campos.
                          ref={field.ref}
                          name={field.name}
                          onBlur={field.onBlur}
                          inputMode="numeric"
                          autoComplete="off"
                          value={field.value}
                          onChange={(e) => {
                            field.onChange(maskCpfCnpj(e.target.value));
                          }}
                          disabled={setup.isPending}
                          {...fieldAria("cpfCnpj", fieldState.error?.message)}
                        />
                      </FieldShell>
                    )}
                  />
                  {/* CPF pede a data de nascimento; CNPJ, o tipo de empresa (regra do parceiro). */}
                  {personKind === "company" ? (
                    <SelectField<FormValues>
                      name="companyType"
                      label="Tipo de empresa"
                      options={[
                        { value: "MEI", label: "MEI" },
                        { value: "LIMITED", label: "LTDA (Sociedade Limitada)" },
                        { value: "INDIVIDUAL", label: "Empresário Individual" },
                        { value: "ASSOCIATION", label: "Associação" },
                      ]}
                      clearable={false}
                      required
                      disabled={setup.isPending}
                    />
                  ) : (
                    <DateField<FormValues>
                      name="birthDate"
                      label="Data de nascimento"
                      max={todayISO()}
                      required={personKind === "person"}
                      disabled={setup.isPending}
                    />
                  )}
                </div>
                {showsPersonAccountNotice(cpfCnpjValue) ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="person-account-notice">
                    {PERSON_ACCOUNT_NOTICE}
                  </p>
                ) : null}

                {/* Um por linha (25/11/2026): no drawer, o celular com o seletor de pais ficava espremido. */}
                <div className="space-y-4">
                  <InputText<FormValues>
                    name="email"
                    type="email"
                    label="E-mail financeiro"
                    hint={FINANCE_EMAIL_HINT}
                    required
                    disabled={setup.isPending}
                  />
                  <InputPhone<FormValues>
                    name="mobilePhone"
                    label="Celular / WhatsApp de contato"
                    placeholder=""
                    required
                    disabled={setup.isPending}
                  />
                </div>

                <InputCurrency<FormValues>
                  name="incomeValueCents"
                  label={personKind === "company" ? "Faturamento mensal" : "Renda mensal"}
                  hint="Valor aproximado. O Asaas usa para validar a conta."
                  required
                  disabled={setup.isPending}
                />

                <div className="space-y-3">
                  <p className="text-sm font-medium text-foreground">Endereço</p>
                  {/* Cidade e UF saem do CEP; o cadastro do recebimento nao as envia. */}
                  <AddressFields<FormValues> prefix="address" required cityStateRequired={false} disabled={setup.isPending} />
                </div>

                {/* Taxas por forma de pagamento (01/11/2026): uma linha por forma, a taxa do plano atual, e quando o dinheiro chega. */}
                <FeeTable />

                {/* Termo de Aceite Jurídico Obrigatório */}
                <div
                  className={cn(
                    "space-y-2 rounded-lg border p-3 transition-colors",
                    termsError
                      ? "border-destructive bg-destructive/5 ring-1 ring-destructive/40"
                      : "border-border/90 bg-muted/30",
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <Controller
                      control={form.control}
                      name="termsAccepted"
                      render={({ field }) => (
                        <Checkbox
                          id="termsAccepted"
                          // ref do formulario (25/11/2026): faltando o aceite, "Ativar" leva o
                          // foco e a rolagem ate aqui, como nos outros campos. A margem deixa o
                          // cartao inteiro a vista, acima do rodape fixo.
                          ref={field.ref}
                          onBlur={field.onBlur}
                          checked={Boolean(field.value)}
                          onCheckedChange={field.onChange}
                          disabled={setup.isPending}
                          aria-invalid={termsError}
                          aria-describedby={termsError ? "termsAccepted-error" : undefined}
                          className={cn("mt-0.5 scroll-my-32", termsError && "border-destructive")}
                        />
                      )}
                    />
                    <div className="space-y-1 text-xs">
                      <label
                        htmlFor="termsAccepted"
                        className="cursor-pointer font-medium leading-tight text-foreground"
                      >
                        Declaro que li e concordo com os Termos da Conta de Recebimento
                      </label>
                      <p className="text-[11px] leading-normal text-muted-foreground">
                        Autorizo o GestaraHub a pedir ao Asaas a abertura da conta em meu nome, e o Asaas a reter de cada cobrança paga a tarifa dele e a taxa de uso do GestaraHub ({platformFeeRuleText("free")} no plano grátis; {platformFeeRuleText("pro")} nos pagos).
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowLegalTerms(true)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                      >
                        <FileText className="size-3" />
                        Ler cláusulas contratuais completas (11 cláusulas)
                      </button>
                      {form.formState.errors.termsAccepted ? (
                        <p id="termsAccepted-error" role="alert" className="pt-1 text-[11px] font-medium text-destructive">
                          {form.formState.errors.termsAccepted.message}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              </DialogBody>

              {slow ? (
                <p
                  role="status"
                  className="shrink-0 border-t border-border/40 bg-muted/40 px-6 py-3 text-sm text-muted-foreground"
                >
                  O Asaas pode levar até 2 minutos para abrir a conta. Não feche esta tela.
                </p>
              ) : null}
              <DialogFormFooter
                isPending={setup.isPending}
                createLabel="Ativar recebimentos"
                pendingLabel="Abrindo sua conta..."
                className="shrink-0 border-t border-border/40 bg-background p-6 pt-4"
                leading={<AsaasSeal />}
              />
            </form>
          </FormProvider>
        </SheetContent>
      </Sheet>

      {/* Modal de Detalhes dos Termos Jurídicos Completos */}
      <Dialog open={showLegalTerms} onOpenChange={setShowLegalTerms}>
        <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
          <DialogHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-14 text-left">
            <div className="flex items-center gap-2">
              <div className="rounded-full bg-primary/10 p-2 text-primary">
                <Scale className="size-5" />
              </div>
              <div>
                <DialogTitle>Termos da Conta de Recebimento e Tarifas</DialogTitle>
                <DialogDescription>
                  Condições para receber pagamentos online pelo Asaas.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Cabecalho e rodape fixos; so as clausulas rolam, como no aviso dos termos de uso. */}
          <DialogBody className="text-xs leading-relaxed text-muted-foreground">
            {/* Box resumo de segurança */}
            <div className="rounded-md border border-primary/20 bg-primary/5 p-3 text-[11px] text-foreground">
              <p className="flex items-center gap-1.5 font-semibold text-primary">
                <Info className="size-4" />
                Prestação de Serviços Financeiros
              </p>
              <p className="mt-1">
                Os serviços financeiros e de pagamentos disponibilizados por meio da presente plataforma, incluindo abertura e manutenção de conta de pagamento, processamento de transações, emissão de boletos, transferências, pagamentos e demais movimentações de valores, são prestados pela {ASAAS_LEGAL_NAME}, instituição de pagamento autorizada a funcionar pelo Banco Central do Brasil. A {COMPANY_NAME} atua exclusivamente como integradora tecnológica e distribuidora da experiência do produto, não sendo instituição financeira ou de pagamento, nem realizando intermediação financeira em nome próprio. O CONTRATANTE declara ciência de que o relacionamento financeiro e de pagamentos e a responsabilidade regulatória pelos serviços acima descritos são do Asaas, nos termos da regulamentação vigente.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                1. Abertura da Conta de Recebimento
              </p>
              <p className="mt-0.5">
                O CONTRATANTE nomeia a {COMPANY_NAME}, inscrita no CNPJ {COMPANY_CNPJ}, titular da plataforma GestaraHub (&ldquo;GestaraHub&rdquo;), como integradora tecnológica para solicitar ao Asaas a abertura da conta de pagamento em seu nome e integrá-la à plataforma, com o propósito restrito de cobrar os pagamentos e mensalidades de seus alunos. A conta, os pagamentos e os saques são serviços do Asaas.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                2. Tarifas do Asaas e Taxa da Plataforma (Divisão Automática de Valores)
              </p>
              <p className="mt-0.5">
                O CONTRATANTE autoriza expressamente que, no exato instante em que o pagamento for confirmado pela rede bancária, o Asaas retenha do valor recebido: (a) a tarifa do Asaas, conforme o meio de pagamento e a tabela vigente da sua conta (inclusive valores promocionais, quando houver); e (b) a taxa de uso da plataforma GestaraHub (software, não tarifa financeira), de {feeClause("free")} no plano grátis, ou de {feeClause("pro")} nos planos pagos. Ao gerar cada cobrança, o CONTRATANTE pode optar por repassar essas taxas ao aluno, que passa a pagar o valor acrescido.
              </p>
              <div className="mt-1.5 rounded-md bg-muted/60 p-2.5 text-[11px] text-foreground">
                <p className="font-medium">Exemplo prático de funcionamento:</p>
                <p className="mt-0.5 text-muted-foreground">
                  Quando um aluno paga uma mensalidade de R$ 150,00 via Pix no plano grátis, saem na hora a tarifa do Asaas (até {formatCents(ASAAS_FEES.pix.fixedCents)}) e a taxa do GestaraHub ({formatCents(EXAMPLE_PLATFORM_CENTS)}, {platformFeePercentText("free")} de {formatCents(EXAMPLE_CENTS)}), e pelo menos {formatCents(EXAMPLE_NET_CENTS)} entram no saldo da sua conta, livres para você transferir via Pix quando quiser. Se você repassar as taxas ao aluno, ele paga o valor acrescido e você recebe os R$ 150,00. Você nunca precisará pagar boletos no fim do mês ou calcular tarifas manualmente.
                </p>
              </div>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                3. Custo Zero em Inadimplência ou Cancelamento
              </p>
              <p className="mt-0.5">
                Não há cobrança de taxa de adesão, mensalidade fixa de conta bancária ou tarifas sobre faturas emitidas que não venham a ser pagas, sejam canceladas ou expirem. As tarifas incidem estrita e exclusivamente sobre transações efetivamente liquidadas com sucesso.
              </p>
            </div>

            <div className="rounded-md border border-amber-500/20 bg-amber-500/5 p-2.5">
              <p className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                <ShieldAlert className="size-4" />
                4. Limitação de Responsabilidade, Bugs e Falhas de Terceiros
              </p>
              <p className="mt-1 text-[11px] text-amber-950/80 dark:text-amber-200/80">
                O GestaraHub atua como fornecedor de software e não como instituição financeira ou garantidora de crédito. A plataforma empenha seus melhores esforços técnicos, mas não se responsabiliza por indisponibilidades temporárias ou oscilações no Sistema de Pagamentos Brasileiro (Pix/BACEN), falhas de operadoras de telecomunicações, atrasos de compensação do Asaas ou eventuais instabilidades técnicas externas. Em caso de inconsistências técnicas de conciliação comprovadas, o GestaraHub atuará de boa-fé para auditar e regularizar os lançamentos. Em nenhuma hipótese o GestaraHub será responsável por lucros cessantes ou danos indiretos.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                5. Contestações de Pagamento (Chargebacks) e Estornos no Cartão
              </p>
              <p className="mt-0.5">
                O CONTRATANTE reconhece que contestações de compra (chargeback) promovidas por portadores de cartão de crédito decorrem da relação comercial entre o aluno e o CONTRATANTE. Em caso de chargeback ou cancelamento motivado por contestação do titular ou suspeita de fraude, o valor contestado e eventuais custos operacionais cobrados pelas adquirentes serão debitados da subconta do CONTRATANTE, eximindo o GestaraHub de qualquer responsabilidade financeira.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                6. Prevenção a Fraudes e Bloqueio Cautelar do Banco Central
              </p>
              <p className="mt-0.5">
                Em estrito cumprimento às normas do Banco Central do Brasil e de Prevenção à Lavagem de Dinheiro (PLD), o Asaas, responsável pela prevenção a fraudes e pela verificação cadastral, pode reter preventivamente valores ou suspender transações em caso de suspeita fundamentada de fraude, inconsistência cadastral grave ou ordem judicial, e o GestaraHub pode suspender o acesso ao recebimento online na plataforma, pelo prazo necessário para a apuração regulatória, sem que isso configure mora ou gere direito a indenização.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                7. Relação com os Alunos e Inexistência de Solidariedade Consumerista
              </p>
              <p className="mt-0.5">
                A prestação de serviços educacionais, esportivos ou de condicionamento físico ocorre exclusivamente entre o CONTRATANTE e seus respectivos alunos. O GestaraHub não possui qualquer vínculo civil, trabalhista ou de consumo com os alunos do CONTRATANTE. O CONTRATANTE compromete-se a isentar e manter o GestaraHub a salvo de quaisquer reclamações em órgãos de defesa do consumidor (PROCON) ou demandas judiciais promovidas por alunos.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                8. Privacidade e Proteção de Dados (LGPD - Lei nº 13.709/2018)
              </p>
              <p className="mt-0.5">
                O CONTRATANTE figura como CONTROLADOR dos dados de seus alunos. O GestaraHub e o Asaas atuam na condição de OPERADORES, tratando dados cadastrais estritamente para a finalidade de emissão de cobrança, conciliação e liquidação financeira, em total conformidade com a Lei Geral de Proteção de Dados.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                9. Obrigações Tributárias e Emissão de Notas Fiscais (NFS-e)
              </p>
              <p className="mt-0.5">
                O CONTRATANTE é o único e integral responsável pelo recolhimento de tributos de sua atividade e pela emissão de notas fiscais de prestação de serviços (NFS-e) aos seus alunos sobre o valor bruto das mensalidades. O GestaraHub emitirá nota fiscal de serviços de tecnologia exclusivamente referente às taxas de uso da plataforma retidas.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                10. Titularidade dos Recursos, Saques via Pix e Rescisão
              </p>
              <p className="mt-0.5">
                Os recursos líquidos recebidos pertencem exclusivamente ao CONTRATANTE e podem ser transferidos via Pix a qualquer momento para a conta bancária do titular cadastrado. O Asaas não cobra as primeiras transferências Pix de cada mês (hoje, 30) e aplica a tarifa da tabela vigente da conta às demais (hoje, R$ 2,00 por transferência). O CONTRATANTE pode desativar a cobrança online a qualquer tempo sem multas rescisórias, desde que liquidadas eventuais pendências de chargebacks ou saldo devedor.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">
                11. Suporte dos Serviços Financeiros
              </p>
              <p className="mt-0.5">
                Dúvidas sobre a conta de pagamento, cobranças e saques podem ser tratadas diretamente com o Asaas, pelo telefone {ASAAS_SUPPORT.phone} ou pelo e-mail {ASAAS_SUPPORT.email}. O suporte do GestaraHub continua disponível para o uso da plataforma.
              </p>
            </div>
          </DialogBody>

          <div className="shrink-0 border-t border-border/40 bg-background p-6 pt-4">
            <Button
              type="button"
              className="w-full"
              onClick={() => setShowLegalTerms(false)}
            >
              Entendido, fechar termos
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function percentLabel(fraction: number): string {
  return `${(fraction * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

/**
 * Taxas por forma de pagamento: tarifa do parceiro (a cheia, sem promocao) e a
 * taxa do GestaraHub do plano atual, so descontadas quando o aluno paga.
 */
function FeeTable() {
  const tier = useSubscriptionTier();
  // Percentual do valor, com minimo e teto (doc 13, 26/11/2026): na tabela so o percentual.
  const platformFee = platformFeePercentText(tier);
  const rows: { icon: ReactNode; method: string; partner: string; when: string; note?: string }[] = [
    {
      icon: <QrCode className="size-4 text-emerald-600 dark:text-emerald-400" />,
      method: "Pix",
      partner: `até ${formatCents(ASAAS_FEES.pix.fixedCents)}`,
      when: "Recebe na hora",
    },
    {
      icon: <CreditCard className="size-4 text-sky-600 dark:text-sky-400" />,
      method: "Cartão de crédito",
      partner: `até ${percentLabel(ASAAS_FEES.creditCard.percent)} + ${formatCents(ASAAS_FEES.creditCard.fixedCents)}`,
      when: "Recebe em até 32 dias",
    },
    {
      icon: <CreditCard className="size-4 text-violet-600 dark:text-violet-400" />,
      method: "Cartão de débito",
      partner: `até ${percentLabel(ASAAS_FEES.debitCard.percent)} + ${formatCents(ASAAS_FEES.debitCard.fixedCents)}`,
      when: "Recebe em até 3 dias",
    },
    {
      icon: <FileText className="size-4 text-amber-600 dark:text-amber-400" />,
      method: "Boleto",
      partner: `até ${formatCents(ASAAS_FEES.boleto.fixedCents)}`,
      when: "Recebe em 1 dia útil",
      note: "Começa desligado; ative em Configurações",
    },
  ];
  return (
    <div className="space-y-3 rounded-lg border border-primary/25 bg-primary/5 p-3.5 text-xs text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/15 pb-2">
        <span className="flex items-center gap-1.5 font-semibold text-primary">
          <Receipt className="size-4" />
          Taxas por forma de pagamento
        </span>
        <span className="text-[11px] text-muted-foreground">Só quando o aluno paga</span>
      </div>

      <table className="w-full text-xs">
        <thead>
          <tr className="text-[11px] text-muted-foreground">
            <th scope="col" className="pb-1.5 text-left font-medium">Forma</th>
            <th scope="col" className="pb-1.5 pl-6 text-right align-bottom font-medium leading-tight">
              Tarifa
              <span className="block">do Asaas</span>
            </th>
            <th scope="col" className="pb-1.5 pl-6 text-right align-bottom font-medium leading-tight">
              Taxa do
              <span className="block">GestaraHub</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {rows.map((row) => (
            <tr key={row.method}>
              <td className="py-2 pr-2">
                <span className="flex items-start gap-2">
                  <span className="mt-0.5 shrink-0">{row.icon}</span>
                  <span className="min-w-0">
                    <span className="block font-medium text-foreground">{row.method}</span>
                    <span className="block text-[11px] text-muted-foreground">{row.when}</span>
                    {row.note ? <span className="block text-[11px] text-muted-foreground">{row.note}</span> : null}
                  </span>
                </span>
              </td>
              <td className="py-2 pl-6 text-right font-semibold whitespace-nowrap tabular-nums">{row.partner}</td>
              <td className="py-2 pl-6 text-right font-semibold whitespace-nowrap tabular-nums">{platformFee}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border border-border/50 bg-background/60 px-3 py-2 text-[11px]">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Zap className="size-3.5 text-amber-500" />
          Transferência Pix para o seu banco
        </span>
        <span className="font-semibold text-emerald-600 dark:text-emerald-400">{pixWithdrawalRuleText()}</span>
      </div>

      <ul className="space-y-1 text-[11px] leading-relaxed text-muted-foreground">
        <li>
          Taxa do GestaraHub do seu plano:{" "}
          {tier === "free"
            ? `${platformFeeRuleText("free")} no Grátis; ${platformFeeRuleText("pro")} nos planos pagos.`
            : `${platformFeeRuleText(tier)} (no Grátis seria ${platformFeeRuleText("free")}).`}
        </li>
        <li>Sem mensalidade nem adesão. Cobrança não paga ou cancelada não custa nada.</li>
        <li>A tarifa do Asaas é a cheia; contas novas costumam ter promoção. A prévia de cada cobrança mostra o líquido, e você pode repassar as taxas ao aluno.</li>
      </ul>
    </div>
  );
}
