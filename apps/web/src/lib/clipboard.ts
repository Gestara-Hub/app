/**
 * Copia um texto que ainda vai chegar do servidor (22/12/2026). O Safari so
 * deixa copiar dentro do clique: com ClipboardItem, a copia comeca no clique e
 * espera o texto. Sem ele, copia quando o texto chega.
 */
export async function copyTextWhenReady(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const blob = text.then((value) => new Blob([value], { type: "text/plain" }));
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    return;
  }
  const value = await text;
  await navigator.clipboard?.writeText(value);
}
