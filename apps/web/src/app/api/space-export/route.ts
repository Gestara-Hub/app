import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/log";
import { documentErrorResponse } from "@/services/server/documents";
import { recordServerAudit, userActor } from "@/services/server/systemAudit";
import { requireSpaceOwner } from "@/services/server/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Baixar dados" (Zona de perigo, 14/12/2026, doc product/24 §8.3): o dono
 * baixa um arquivo com os dados do espaco, tambem com a exclusao agendada.
 * Sem token, segredo, hash nem chave (`public.space_data_export`, migracao 123).
 */
export async function GET() {
  try {
    const owner = await requireSpaceOwner();
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("space_data_export", { p_org: owner.organizationId });
    if (error) {
      logError("[spaceExport] Exportação falhou:", error);
      return Response.json({ message: "Não foi possível gerar o arquivo agora. Tente de novo." }, { status: 500 });
    }
    const actor = await userActor(admin, { organizationId: owner.organizationId, userId: owner.userId, profile: "owner" });
    await recordServerAudit(admin, {
      organizationId: owner.organizationId,
      actor,
      action: "updated",
      target: { type: "settings", id: owner.organizationId, label: "Exportação dos dados do espaço" },
      predicate: "baixou os dados do espaço",
      security: true,
    });
    const day = new Date().toISOString().slice(0, 10);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="dados-do-espaco-${day}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return documentErrorResponse(error);
  }
}
