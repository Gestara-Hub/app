import { z } from "zod";
import { todayISO } from "@gestarahub/core/date";
import { isValidCpfOrCnpj } from "@gestarahub/core/payer";

/**
 * Validade do cartao (27/11/2026): formato MM/AA, mes de 01 a 12 e nao vencida
 * (o cartao vale ate o fim do mes impresso). Ate 20 anos a frente.
 */
export function cardExpiryIssue(value: string, today: string): string | null {
  const match = /^(\d{2})\/(\d{2})$/.exec(value.trim());
  if (!match) return "Use o formato MM/AA.";
  const month = Number(match[1]);
  if (month < 1 || month > 12) return "Mês inválido: use de 01 a 12.";
  const year = 2000 + Number(match[2]);
  const [thisYear, thisMonth] = today.split("-").map(Number);
  if (year < thisYear || (year === thisYear && month < thisMonth)) return "Cartão vencido.";
  if (year > thisYear + 20) return "Confira o ano da validade.";
  return null;
}

export const subscriptionCheckoutSchema = z
  .object({
    customerName: z
      .string()
      .trim()
      .min(3, "Informe a razão social ou nome do titular (mínimo 3 letras)."),
    customerEmail: z
      .string()
      .trim()
      .email("Informe um e-mail válido para recibos e faturas."),
    customerCpfCnpj: z
      .string()
      .trim()
      .min(1, "Informe o CPF ou CNPJ.")
      .refine(
        (val) => isValidCpfOrCnpj(val),
        "CPF ou CNPJ inválido. Confira os números.",
      ),
    customerPhone: z.string().optional(),
    // Endereco do pagador (doc technical/24 §7.1 B): a nota fiscal do plano e o
    // pagamento por cartao (CEP e numero do titular) exigem. Cidade e UF vem do CEP.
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
    billingType: z.enum(["PIX", "CREDIT_CARD"]),
    // Campos opcionais no schema base, validados no superRefine se for Cartão
    cardNumber: z.string().optional(),
    cardHolder: z.string().optional(),
    cardExpiry: z.string().optional(),
    cardCvv: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.billingType === "CREDIT_CARD") {
      // O Asaas exige o telefone do titular do cartao.
      if ((data.customerPhone ?? "").replace(/\D/g, "").length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customerPhone"],
          message: "Informe o telefone com DDD para pagar com cartão.",
        });
      }
      const cleanCard = (data.cardNumber || "").replace(/\D/g, "");
      if (cleanCard.length < 13 || cleanCard.length > 19) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cardNumber"],
          message: "Número de cartão de crédito inválido.",
        });
      }

      if (!data.cardHolder || data.cardHolder.trim().length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cardHolder"],
          message: "Informe o nome exatamente como impresso no cartão.",
        });
      }

      const expiryIssue = cardExpiryIssue(data.cardExpiry || "", todayISO());
      if (expiryIssue) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["cardExpiry"], message: expiryIssue });
      }

      const cvv = (data.cardCvv || "").trim();
      if (cvv.length < 3 || cvv.length > 4 || !/^\d+$/.test(cvv)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cardCvv"],
          message: "Use 3 ou 4 dígitos.",
        });
      }
    }
  });

export type SubscriptionCheckoutFormValues = z.infer<
  typeof subscriptionCheckoutSchema
>;
