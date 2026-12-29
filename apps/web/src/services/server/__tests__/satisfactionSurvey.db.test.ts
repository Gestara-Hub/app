import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { SatisfactionRoundResult, SatisfactionRoundSummary } from "@gestarahub/contracts";
import { submitSatisfactionAnswerAction } from "@/app/(marketing)/p/s/[code]/actions";
import { serviceAction } from "@/services/world/serviceActions";
import { adminClient, createTestTenant, sessionClient, signInAs, type TestTenant } from "@/test/db";
import { loadPublicSatisfactionSurvey } from "../satisfactionSurveyPage";

/**
 * Pesquisa de satisfacao no banco (doc product/37): a rodada, a resposta pela
 * pagina publica, quem le, a exportacao (migracao 145) e a exclusao do espaco.
 */

// Um IP por execucao: o limite por hora fica gravado no banco.
const ip = vi.hoisted(() => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.8`);
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": ip, "user-agent": "teste" }),
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

const admin = adminClient();
let tenant: TestTenant;
let studentId: string;

async function call<T>(method: string): Promise<T> {
  const result = await serviceAction(method, []);
  if (!result.ok) throw new Error(`${method}: ${JSON.stringify(result.error)}`);
  return result.data as T;
}

async function invite(): Promise<{ id: string; code: string }> {
  expect(await call<SatisfactionRoundResult>("communication.startSatisfactionRound")).toMatchObject({ invited: 1, queued: 0 });
  const { data } = await admin.from("satisfaction_surveys").select("id, code").eq("organization_id", tenant.organizationId).single().throwOnError();
  return data as { id: string; code: string };
}

beforeEach(async () => {
  tenant = await createTestTenant({ name: "Studio Pesquisa", subscription: { tier: "pro" } });
  const organization_id = tenant.organizationId;
  const [teacherId, classId] = [randomUUID(), randomUUID()];
  studentId = randomUUID();
  await admin.from("professionals").insert({ id: teacherId, organization_id, unit_id: tenant.unitId, name: "Carlos" }).throwOnError();
  await admin
    .from("class_groups")
    .insert({ id: classId, organization_id, unit_id: tenant.unitId, name: "Adulto", instructor_id: teacherId, start_date: "2026-01-05" })
    .throwOnError();
  await admin
    .from("clients")
    .insert({ id: studentId, organization_id, name: "Bia Souza", phone: "+5511977770000", whatsapp_consent_status: "granted" })
    .throwOnError();
  await admin
    .from("enrollments")
    .insert({ organization_id, class_group_id: classId, student_id: studentId, status: "active", enrolled_at: new Date(Date.now() - 90 * 86_400_000).toISOString() })
    .throwOnError();
});

afterEach(async () => {
  await tenant.remove();
});

describe("pesquisa de satisfação no banco", () => {
  it("rodada, resposta pela página pública uma vez só e resultado", async () => {
    const { code } = await invite();
    // A pagina publica so conhece o nome do espaco.
    expect(await loadPublicSatisfactionSurvey(code)).toEqual({ spaceName: "Studio Pesquisa", status: "open" });

    expect(await submitSatisfactionAnswerAction({ code, score: 11 })).toMatchObject({ ok: false, error: "Escolha uma nota de 0 a 10." });
    expect(await submitSatisfactionAnswerAction({ code, score: 4, comment: "  Mais horários  " })).toEqual({ ok: true });
    expect(await submitSatisfactionAnswerAction({ code, score: 10 })).toEqual({ ok: false, error: "Esta pesquisa já foi respondida. Obrigado!" });
    expect(await loadPublicSatisfactionSurvey(code)).toMatchObject({ status: "answered" });

    const [round] = await call<SatisfactionRoundSummary[]>("communication.listSatisfactionRounds");
    expect(round).toMatchObject({ invited: 1, answered: 1, nps: -100, detractors: 1 });
    expect(round.answers[0]).toMatchObject({ studentName: "Bia Souza", score: 4, comment: "Mais horários" });
  });

  it("código inexistente, link vencido e espaço inativo não respondem", async () => {
    const { id, code } = await invite();
    expect(await loadPublicSatisfactionSurvey("a".repeat(24))).toBeNull();
    expect(await submitSatisfactionAnswerAction({ code: "a".repeat(24), score: 9 })).toEqual({ ok: false, error: "Esta pesquisa não existe." });

    await admin.from("satisfaction_surveys").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", id).throwOnError();
    expect(await loadPublicSatisfactionSurvey(code)).toMatchObject({ status: "expired" });
    expect(await submitSatisfactionAnswerAction({ code, score: 9 })).toEqual({ ok: false, error: "O prazo desta pesquisa acabou." });

    await admin.from("organizations").update({ status: "inactive" }).eq("id", tenant.organizationId).throwOnError();
    expect(await loadPublicSatisfactionSurvey(code)).toBeNull();
  });

  it("direto no banco, só proprietário e gerente leem e ninguém grava", async () => {
    const { id } = await invite();
    const read = async () => (await sessionClient().from("satisfaction_surveys").select("id")).data ?? [];
    expect(await read()).toHaveLength(1);
    expect((await sessionClient().from("satisfaction_surveys").update({ score: 10 }).eq("id", id)).error).not.toBeNull();
    for (const profile of ["professional", "attendant"] as const) {
      await signInAs(await tenant.addUser(profile));
      expect(await read()).toHaveLength(0);
      expect((await serviceAction("communication.listSatisfactionRounds", [])).ok).toBe(false);
    }
  });

  it("sai na exportação do dono e é apagada com o espaço excluído", async () => {
    const { id, code } = await invite();
    await submitSatisfactionAnswerAction({ code, score: 9, comment: "Tudo ótimo" });
    const { data } = await admin.rpc("space_data_export", { p_org: tenant.organizationId }).throwOnError();
    expect((data as { satisfaction_surveys: unknown[] }).satisfaction_surveys).toEqual([expect.objectContaining({ id, score: 9, comment: "Tudo ótimo" })]);

    await admin.from("organizations").update({ status: "deleted" }).eq("id", tenant.organizationId).throwOnError();
    expect((await admin.from("satisfaction_surveys").select("id").eq("organization_id", tenant.organizationId)).data).toEqual([]);
  });
});
