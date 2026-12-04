import { cn } from "@/lib/utils";

/**
 * Selo "Servicos financeiros Asaas" (homologacao BaaS, 04/12/2026; playbook do
 * Asaas e Resolucao Conjunta 16/2025): toda tela que abre conta, cobra ou
 * movimenta dinheiro mostra quem presta o servico financeiro. As URLs sao as
 * homologadas pelo Asaas para o GestaraHub (o `id` identifica a nossa conta) e
 * nao podem ser copiadas para o projeto: o Asaas troca a arte no mesmo endereco.
 *
 * Tema claro: selo positivo (azul). Tema escuro: negativo branco. O `<img>` nao
 * pode usar `referrerPolicy="no-referrer"`: o Asaas confere pelo Referer que o
 * selo carregou no nosso dominio (o site manda a origem,
 * `strict-origin-when-cross-origin` em next.config).
 */
const SEAL_ID = "f13722c7-4b0f-47d9-8de0-95c1ca33ee2a";
const SEAL_BASE = "https://baas.asaas.com/selos/Servicos_financeiros_Asaas-Reduzida";
const SEAL_LIGHT = `${SEAL_BASE}-Positivo.svg?id=${SEAL_ID}`;
const SEAL_DARK = `${SEAL_BASE}-Negativo-Branco.svg?id=${SEAL_ID}`;
const SEAL_ALT = "Serviços financeiros Asaas";

/** Canais de suporte do Asaas para pagamentos e saques (playbook, "Suporte ao cliente final"). */
export const ASAAS_SUPPORT = {
  phone: "0800 009 0037",
  phoneHref: "tel:08000090037",
  email: "contato@asaas.com.br",
} as const;

export function AsaasSeal({ className }: { className?: string }) {
  return (
    <a
      href="https://www.asaas.com"
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${SEAL_ALT} (abre o site do Asaas)`}
      className={cn("inline-flex shrink-0 rounded-sm", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- selo servido pelo Asaas, sem otimizacao do Next */}
      <img src={SEAL_LIGHT} alt={SEAL_ALT} width={109} height={40} className="h-10 w-[109px] dark:hidden" />
      {/* eslint-disable-next-line @next/next/no-img-element -- selo servido pelo Asaas, sem otimizacao do Next */}
      <img src={SEAL_DARK} alt="" aria-hidden width={109} height={40} className="hidden h-10 w-[109px] dark:block" />
    </a>
  );
}

/**
 * Selo com a linha de quem presta o servico e o suporte do Asaas. Vai nas telas
 * de dinheiro em que cabe uma linha (Recebimentos online, saque).
 */
export function AsaasFinancialNotice({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}>
      <AsaasSeal />
      <p className="min-w-0 flex-1 basis-56 text-xs text-muted-foreground">
        Conta, pagamentos e saques são serviços do Asaas, instituição de pagamento autorizada pelo Banco Central.
        Suporte do Asaas:{" "}
        <a href={ASAAS_SUPPORT.phoneHref} className="whitespace-nowrap font-medium text-foreground hover:underline">
          {ASAAS_SUPPORT.phone}
        </a>{" "}
        ou{" "}
        <a href={`mailto:${ASAAS_SUPPORT.email}`} className="font-medium text-foreground hover:underline">
          {ASAAS_SUPPORT.email}
        </a>
        .
      </p>
    </div>
  );
}
