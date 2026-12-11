import type { Metadata } from "next";
import { PublicLegalFooter } from "@/components/shared/public-legal-footer";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Clock, MessageCircle } from "lucide-react";
import { formatCents } from "@gestarahub/core/format";
import logoLightImage from "@/assets/logo-light.svg";
import logoDarkImage from "@/assets/logo-dark.svg";
import { loadChargeInvoice } from "@/services/server/paymentPage";
import { ChargeInvoiceCheckout } from "./charge-invoice-checkout";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fatura de Pagamento | GestaraHub",
  robots: { index: false, follow: false },
};

export default async function ChargeInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const invoice = await loadChargeInvoice(id);

  if (!invoice) notFound();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/20 px-4 py-10 print:min-h-0 print:bg-white print:py-0">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex justify-center">
          <Image
            src={logoLightImage}
            alt="GestaraHub"
            className="h-10 w-auto dark:hidden"
            priority
          />
          <Image
            src={logoDarkImage}
            alt="GestaraHub"
            className="hidden h-10 w-auto dark:block"
            priority
          />
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-lg print:shadow-none">
          {invoice.state === "unavailable" ? (
            // Sem recebimentos online: o lembrete do WhatsApp traz esta pagina no
            // botao "Ver cobrança" (10/12/2026), entao ela mostra a cobranca e o
            // contato do espaco para combinar o pagamento.
            <div className="space-y-5">
              <div className="space-y-1 text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {invoice.organizationName}
                </p>
                <h1 className="min-w-0 break-words text-lg font-bold text-foreground">{invoice.label}</h1>
                <p className="text-3xl font-extrabold tracking-tight text-foreground">
                  {formatCents(invoice.amountCents)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Aluno: <strong className="text-foreground">{invoice.studentName}</strong> · Vence em{" "}
                  {invoice.dueDate.split("-").reverse().join("/")}
                </p>
              </div>
              <p className="text-center text-sm text-muted-foreground">
                Combine o pagamento direto com o espaço.
              </p>
              {invoice.contactWhatsapp ? (
                <a
                  href={`https://wa.me/${invoice.contactWhatsapp}?text=${encodeURIComponent(
                    `Olá! Quero combinar o pagamento: ${invoice.label}, ${formatCents(invoice.amountCents)}.`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-9 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <MessageCircle className="size-4" aria-hidden />
                  Falar com o espaço
                </a>
              ) : null}
            </div>
          ) : invoice.state === "canceled" ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Clock className="size-6" />
              </div>
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-foreground">
                  Cobrança cancelada
                </h1>
                <p className="text-xs text-muted-foreground">
                  Esta cobrança foi cancelada ou substituída por <strong className="text-foreground">{invoice.organizationName}</strong>.
                </p>
              </div>
            </div>
          ) : (
            <ChargeInvoiceCheckout invoice={invoice} />
          )}
        </div>

        {invoice.state === "unavailable" ? null : (
          <p className="text-center text-xs text-muted-foreground">
            Pagamento seguro processado pela plataforma GestaraHub, com a Asaas Gestão Financeira IP S.A. como instituição de pagamento.
          </p>
        )}
        <PublicLegalFooter />
      </div>
    </div>
  );
}
