import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/session";
import { decodeSession } from "@/lib/session-cookie";
import { requireTenant, termsRequired } from "@/services/server/tenant";
import { saveAttachmentInStorage } from "@/services/attachments/attachmentsBackend";
import { isApiError, type FileAttachment } from "@gestarahub/contracts";
import { logError, noteDenied } from "@/lib/log";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { UnsafeFileError, sanitizeUpload } from "@/services/attachments/sanitizeUpload";
import { MAX_UPLOAD_BYTES, STORED_FILE_TYPES, contentMatchesType, formatBytes } from "@/lib/files";

export async function POST(req: NextRequest) {
  // Quem enviou, para a contagem de recusas em serie (22/12/2026).
  let who: { userId?: string; organizationId?: string } | undefined;
  try {
    const cookieStore = await cookies();
    const rawSession = cookieStore.get(SESSION_COOKIE)?.value;
    const session = decodeSession(rawSession);

    if (!session?.organizationId) {
      return NextResponse.json({ message: "Não autorizado." }, { status: 401 });
    }
    // Sessao conferida no banco (2FA, espaco ativo) e Termos aceitos (22/12/2026).
    const ctx = await requireTenant();
    who = { userId: ctx.userId, organizationId: ctx.organizationId };
    if (ctx.organizationId !== session.organizationId) {
      return NextResponse.json({ message: "Não autorizado." }, { status: 401 });
    }
    if (!ctx.termsAccepted) throw termsRequired();

    // Um arquivo por requisicao, ate 4 MB (o navegador ja manda assim). Corpo
    // maior que isso nem e lido.
    const tooBig = () =>
      NextResponse.json(
        { message: `Arquivo maior que ${formatBytes(MAX_UPLOAD_BYTES)}. Envie um arquivo menor.` },
        { status: 413 },
      );
    const declaredLength = Number(req.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_UPLOAD_BYTES + 64 * 1024) return tooBig();

    // Envio fora do formato de arquivo (chamada montada a mao): recusa sem registrar erro.
    if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
      return NextResponse.json({ message: "Envie o arquivo pelo formulário." }, { status: 400 });
    }
    const formData = await req.formData();
    const files = formData.getAll("files") as File[];

    if (!files || files.length === 0) {
      return NextResponse.json({ message: "Nenhum arquivo enviado." }, { status: 400 });
    }
    if (files.length > 1) {
      return NextResponse.json({ message: "Envie um arquivo por vez." }, { status: 400 });
    }
    if (files.some((file) => file.size > MAX_UPLOAD_BYTES)) return tooBig();
    // A tela so deixa escolher imagem ou PDF; o armazenamento recusaria o resto.
    if (files.some((file) => !STORED_FILE_TYPES.includes(file.type))) {
      noteDenied(415, "upload.type", who);
      return NextResponse.json({ message: "Tipo de arquivo não aceito. Envie uma imagem ou PDF." }, { status: 415 });
    }

    // Limite por pessoa (22/12/2026): 60 arquivos por hora, para ninguem encher o armazenamento.
    if (!(await checkRateLimit({ key: `upload:${session.id}`, maxRequests: 60, windowSeconds: 3600 }))) {
      return NextResponse.json({ message: "Muitos arquivos em pouco tempo. Tente de novo daqui a pouco." }, { status: 429 });
    }

    const results: FileAttachment[] = [];

    for (const file of files) {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (!contentMatchesType(new Uint8Array(arrayBuffer.slice(0, 16)), file.type)) {
        return NextResponse.json({ message: "O arquivo não parece ser uma imagem ou PDF válido." }, { status: 415 });
      }

      // Imagem regravada sem os dados da foto; PDF sem conteudo ativo (22/12/2026).
      let clean: { buffer: Buffer; type: string };
      try {
        clean = await sanitizeUpload(buffer, file.type);
      } catch (err) {
        if (err instanceof UnsafeFileError) noteDenied(415, "upload.content", who);
        if (err instanceof UnsafeFileError) return NextResponse.json({ message: err.message }, { status: 415 });
        throw err;
      }

      const attachment = await saveAttachmentInStorage(
        {
          name: storedName(file.name, clean.type),
          type: clean.type,
          size: clean.buffer.length,
          buffer: clean.buffer,
        },
        session.organizationId,
      );

      results.push(attachment);
    }

    return NextResponse.json({ attachments: results });
  } catch (error) {
    // Sem permissao ou sessao vencida: resposta do proprio erro, sem registrar falha.
    if (isApiError(error)) {
      noteDenied(error.httpStatus, "upload", who);
      return NextResponse.json({ message: error.message }, { status: error.httpStatus ?? 400 });
    }
    logError("[POST /api/attachments] Erro no upload:", error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Erro interno no upload." },
      { status: 500 },
    );
  }
}

/** Nome guardado: sem caminho nem caracteres de controle, ate 120 letras, com a extensao do tipo final. */
function storedName(name: string, type: string): string {
  const base = (name.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 120) || "arquivo";
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "application/pdf": "pdf" }[type];
  if (!ext) return base;
  const stem = base.replace(/\.[A-Za-z0-9]{1,5}$/, "");
  return `${stem}.${ext}`;
}
