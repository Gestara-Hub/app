import { loadSpaceLogo } from "@/services/server/documents";
import { requireTenant } from "@/services/server/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Logo do espaco para a previa dos documentos na tela (a mesma do PDF). Sem
 * logo ou sem sessao: 204, e a previa mostra so o nome. A marca do GestaraHub
 * fica no rodape (23/12/2026).
 */
export async function GET() {
  try {
    const ctx = await requireTenant();
    const logo = await loadSpaceLogo(ctx.organizationId);
    const match = logo ? /^data:([^;]+);base64,(.+)$/.exec(logo.src) : null;
    if (match) {
      return new Response(new Uint8Array(Buffer.from(match[2], "base64")), {
        headers: { "Content-Type": match[1], "Cache-Control": "private, max-age=300" },
      });
    }
  } catch {
    // Sem sessao: sem logo.
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "private, max-age=300" } });
}
