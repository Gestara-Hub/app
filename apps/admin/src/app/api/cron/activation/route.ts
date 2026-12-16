import { NextResponse, type NextRequest } from "next/server";
import { runActivationEmails } from "@/lib/server/activation-emails";
import { isCronAuthorized } from "@/lib/server/cron-auth";

/** Ate 50 e-mails, um por vez. */
export const maxDuration = 60;

/**
 * E-mails automaticos para quem criou o espaco e parou (doc product/33): dia
 * util, 9h de Brasilia (`vercel.json`). Desligada em Configurações, nao faz nada.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const result = await runActivationEmails();
  if (result.failed > 0) console.error(`[activation] ${result.failed} e-mail(s) automático(s) não saíram.`);
  return NextResponse.json({ ok: true, ...result });
}
