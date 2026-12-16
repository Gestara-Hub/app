import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminClient, createTestTenant, type TestTenant } from "@/test/db";
import type { TenantContext } from "@/services/server/tenant";
import { forgetCachedWorld, runInWorld } from "../runWorld";
import { resolveServiceMethod } from "../registry";

/**
 * "Atualizar" de Cobrancas depois da baixa pelo webhook (07/12/2026): a leitura
 * pelo servico (com recorte e cache por versao) ve a gravacao direta no banco.
 */

let tenant: TestTenant;
let ctx: TenantContext;

beforeEach(async () => {
  tenant = await createTestTenant();
  ctx = {
    client: adminClient(),
    organizationId: tenant.organizationId,
    userId: tenant.owner.id,
    profile: "owner",
    require: () => undefined,
  } as unknown as TenantContext;
});

afterEach(async () => {
  forgetCachedWorld(tenant.organizationId);
  await tenant.remove();
});

async function listStatuses(competence: string) {
  const resolved = (await resolveServiceMethod("billing.listCharges"))!;
  const args = [{ competence }];
  const list = (await runInWorld(ctx, () => resolved.run(...args), resolved.slice ? { fn: resolved.slice, args, name: "billing.listCharges" } : { name: "billing.listCharges" })) as Array<{ id: string; status: string }>;
  return list.map((c) => c.status);
}

describe("Atualizar depois do webhook", () => {
  it("baixa gravada direto no banco aparece na leitura seguinte", async () => {
    // Mes que vem: nunca vencida, em qualquer dia em que o teste rode.
    const next = new Date();
    next.setUTCMonth(next.getUTCMonth() + 1, 1);
    const competence = next.toISOString().slice(0, 7);
    const { data: client } = await adminClient()
      .from("clients")
      .insert({ organization_id: tenant.organizationId, name: "Pedro", phone: "11977770000" })
      .select("id")
      .single()
      .throwOnError();
    const { data: charge } = await adminClient()
      .from("charges")
      .insert({
        organization_id: tenant.organizationId,
        student_id: client!.id,
        kind: "extra",
        description: "Taxa",
        due_date: `${competence}-28`,
        competence,
        amount_cents: 600,
        status: "pending",
      })
      .select("id")
      .single()
      .throwOnError();
    expect(await listStatuses(competence)).toEqual(["pending"]);
    await adminClient()
      .from("charges")
      .update({ status: "paid", paid_at: new Date().toISOString(), paid_via: "online" })
      .eq("id", charge!.id)
      .throwOnError();
    expect(await listStatuses(competence)).toEqual(["paid"]);
  });
});
