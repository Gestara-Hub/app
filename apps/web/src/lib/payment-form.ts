import { z } from "zod";
import { TRANSACTION_CODE_MAX_LENGTH } from "@gestarahub/contracts";
import { RECEIPT_FILE_RULES, uploadsSchema } from "./files";
import { dateInSpace } from "@gestarahub/core/date";

/**
 * Formulario de registrar pagamento (mensalidade, lancamento, professor):
 * forma obrigatoria, dia do pagamento (padrao hoje, nunca no futuro) e
 * comprovantes opcionais (imagem ou PDF), guardados no registro pago.
 */
export const paymentFormSchema = z.object({
  method: z.enum(["pix", "cash", "card", "other"], { error: "Selecione a forma de pagamento." }),
  paidOn: z
    .string()
    .min(1, "Informe a data do pagamento.")
    .refine((value) => value <= dateInSpace(), "A data do pagamento não pode ser futura."),
  // Comprovantes sobem ao serem escolhidos; salvar so com todos enviados.
  receipts: uploadsSchema(RECEIPT_FILE_RULES),
  // Cobrancas: codigo do comprovante da maquininha do espaco ou do Pix (opcional).
  transactionCode: z
    .string()
    .trim()
    .max(TRANSACTION_CODE_MAX_LENGTH, `Use até ${TRANSACTION_CODE_MAX_LENGTH} caracteres.`)
    .optional(),
});

export type PaymentFormValues = z.infer<typeof paymentFormSchema>;
