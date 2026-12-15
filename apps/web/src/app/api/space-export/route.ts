import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/log";
import { checkMoneyOutCode, type MoneyOutConfirmation } from "@/services/onlinePayments/moneyOutCode";
import { documentErrorResponse } from "@/services/server/documents";
import { recordServerAudit, userActor } from "@/services/server/systemAudit";
import { requireSpaceOwner } from "@/services/server/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Baixar dados" (Zona de perigo, 14/12/2026, doc product/24 §8.3): o dono
 * baixa um arquivo com os dados do espaco, tambem com a exclusao agendada.
 * Pede o codigo do aplicativo ou do e-mail (15/12/2026): o arquivo leva os
 * dados de todos os alunos. Por isso POST, e nao um link.
 * Sem token, segredo, hash nem chave (`public.space_data_export`, migracao 123).
 */
export async function POST(request: Request) {
  try {
    const owner = await requireSpaceOwner();
    const codeError = await checkMoneyOutCode(await confirmationFrom(request), "space_export");
    if (codeError) return Response.json({ message: codeError }, { status: 403 });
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

/** O codigo do corpo do pedido; formato estranho conta como sem codigo. */
async function confirmationFrom(request: Request): Promise<MoneyOutConfirmation | undefined> {
  const body = (await request.json().catch(() => null)) as { method?: unknown; code?: unknown } | null;
  if ((body?.method !== "app" && body?.method !== "email") || typeof body.code !== "string") return undefined;
  return { method: body.method, code: body.code };
}
