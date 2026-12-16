/**
 * Link que abre o app ja com o "Fale com a gente" aberto (botoes dos e-mails).
 * O app guarda o parametro no login e na ida para a configuracao inicial.
 */
export const SUPPORT_LINK_PARAM = "support";
export const SUPPORT_LINK_PATH = `/dashboard?${SUPPORT_LINK_PARAM}=1`;

/** Link completo, a partir do endereco do app (`https://...`, com ou sem barra no fim). */
export function supportLinkUrl(appUrl: string): string {
  return `${appUrl.replace(/\/+$/, "")}${SUPPORT_LINK_PATH}`;
}

/** Se o endereco (caminho com query, ou so a query) pede o Fale com a gente. */
export function hasSupportLink(path: string | null | undefined): boolean {
  const query = path?.split("#")[0].split("?")[1];
  return new URLSearchParams(query ?? "").get(SUPPORT_LINK_PARAM) === "1";
}

/** Configuracao inicial, sem perder o pedido de abrir o Fale com a gente. */
export function setupPathFrom(path: string | null | undefined): string {
  return hasSupportLink(path) ? `/setup?${SUPPORT_LINK_PARAM}=1` : "/setup";
}
