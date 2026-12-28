import { inflateSync } from "node:zlib";
import sharp from "sharp";

/**
 * Limpeza do arquivo antes de guardar (22/12/2026, doc technical/21 §3):
 *
 * - Imagem: o servidor abre e grava uma copia nova. Some o que vem escondido
 *   na foto (GPS e dados do aparelho, que a foto de comprovante feita no
 *   celular costuma levar) e qualquer conteudo extra colado na imagem; foto
 *   enorme e reduzida, e imagem de milhoes de pixels que trava a memoria e
 *   recusada.
 * - PDF: recusa conteudo ativo (script, abrir programa, arquivo embutido,
 *   formulario que envia dados). Comprovante e nota fiscal nao precisam disso.
 */

/** Imagem maior que isso (pixels) nem e aberta: protege a memoria do servidor. */
const MAX_INPUT_PIXELS = 50_000_000;
/** Lado maior da imagem guardada (comprovante legivel, arquivo pequeno). */
const MAX_SIDE = 3000;

export class UnsafeFileError extends Error {}

export async function sanitizeImage(buffer: Buffer, type: string): Promise<{ buffer: Buffer; type: string }> {
  const animated = type === "image/gif" || type === "image/webp";
  let image: ReturnType<typeof sharp>;
  try {
    image = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated });
    await image.metadata();
  } catch {
    throw new UnsafeFileError("A imagem está corrompida ou é grande demais.");
  }
  // Gira pela orientacao da camera antes de descartar os dados da foto.
  const pipeline = image.rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true });
  try {
    switch (type) {
      case "image/png":
        return { buffer: await pipeline.png({ compressionLevel: 9 }).toBuffer(), type };
      case "image/webp":
        return { buffer: await pipeline.webp({ quality: 85 }).toBuffer(), type };
      case "image/gif":
        return { buffer: await pipeline.gif().toBuffer(), type };
      default:
        return { buffer: await pipeline.jpeg({ quality: 85, mozjpeg: true }).toBuffer(), type: "image/jpeg" };
    }
  } catch {
    throw new UnsafeFileError("A imagem está corrompida ou é grande demais.");
  }
}

/** Nomes do PDF que executam algo ou carregam outro arquivo. */
const ACTIVE_PDF_NAMES =
  /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData|GoToE)(?=[\s()<>[\]{}/%]|$)/;
/** Teto do que se descompacta de um PDF (arquivo pequeno que vira gigabytes). */
const MAX_INFLATED_BYTES = 64 * 1024 * 1024;

/** `/J#61vaScript` e o mesmo nome que `/JavaScript`: desfaz o escape antes de procurar. */
function decodeNames(text: string): string {
  return text.replace(/#([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Procura os nomes ativos no PDF, inclusive dentro das partes compactadas
 * (onde o PDF moderno guarda os objetos). `null` quando nao ha nada ativo.
 */
export function pdfActiveContent(buffer: Buffer): string | null {
  const raw = buffer.toString("latin1");
  const direct = decodeNames(raw).match(ACTIVE_PDF_NAMES);
  if (direct) return direct[1];

  let inflatedTotal = 0;
  const streamRe = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamRe.exec(raw))) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    streamRe.lastIndex = end;
    const chunk = buffer.subarray(start, end);
    let inflated: Buffer;
    try {
      inflated = inflateSync(chunk, { maxOutputLength: MAX_INFLATED_BYTES - inflatedTotal });
    } catch (err) {
      // Parte que nao e zlib (imagem JPEG, texto puro): segue. Passou do teto: recusa.
      if ((err as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") return "compactação excessiva";
      continue;
    }
    inflatedTotal += inflated.length;
    if (inflatedTotal >= MAX_INFLATED_BYTES) return "compactação excessiva";
    const found = decodeNames(inflated.toString("latin1")).match(ACTIVE_PDF_NAMES);
    if (found) return found[1];
  }
  return null;
}

/** Imagem regravada; PDF conferido. Lanca `UnsafeFileError` com a mensagem para a pessoa. */
export async function sanitizeUpload(buffer: Buffer, type: string): Promise<{ buffer: Buffer; type: string }> {
  if (type === "application/pdf") {
    if (pdfActiveContent(buffer)) {
      throw new UnsafeFileError("Este PDF tem conteúdo ativo (script ou arquivo embutido). Envie uma versão impressa em PDF ou uma foto.");
    }
    return { buffer, type };
  }
  return sanitizeImage(buffer, type);
}
