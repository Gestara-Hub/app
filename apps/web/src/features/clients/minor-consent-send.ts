import { toast } from "@/lib/toast";
import { getMinorConsentLinkAction } from "@/services/legalConsent/actions";
import { copyTextWhenReady } from "@/lib/clipboard";
import { openWhatsAppWhenReady } from "@/lib/whatsapp";
import type { Client } from "@gestarahub/contracts";

/**
 * Envio do link da autorizacao do responsavel (22/12/2026): o link e assinado
 * no servidor e vale 30 dias, entao a tela pede o link na hora. Com telefone,
 * abre o WhatsApp com a mensagem; sem telefone (ou `copy`), copia o link.
 */
export function sendMinorConsentLink(
  student: Pick<Client, "id" | "name" | "phone" | "guardians">,
  options: { copy?: boolean; organizationName?: string } = {},
): void {
  const link = getMinorConsentLinkAction(student.id).then((result) => {
    if (!result.url) throw new Error(result.error ?? "Não foi possível gerar o link.");
    return result.url;
  });
  const guardian = student.guardians?.find((g) => Boolean(g.phone)) || student.guardians?.[0];
  const targetPhone = guardian?.phone || student.phone;
  const fail = (error: unknown) => toast.error(error instanceof Error ? error.message : "Não foi possível gerar o link.");

  if (options.copy || !targetPhone) {
    copyTextWhenReady(link).then(
      () =>
        options.copy
          ? toast.success("Link copiado. Ele vale 30 dias.")
          : toast.info("Nenhum telefone de contato encontrado. Link copiado; ele vale 30 dias."),
      fail,
    );
    return;
  }

  const greeting = guardian?.name ? `, ${guardian.name}` : "";
  const where = options.organizationName ? ` na ${options.organizationName}` : "";
  const cleanPhone = targetPhone.replace(/\D/g, "");
  const phoneWithCountry = cleanPhone.length <= 11 ? `55${cleanPhone}` : cleanPhone;
  const whatsapp = link.then((url) => {
    const msg = `Olá${greeting}! Segue o link de autorização de matrícula e LGPD do aluno(a) ${student.name}${where}:\n\n${url}\n\nPor favor, acesse o link para conferir e confirmar pelo celular. O link vale 30 dias. Obrigado!`;
    return `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(msg)}`;
  });
  openWhatsAppWhenReady(whatsapp).catch(fail);
}
