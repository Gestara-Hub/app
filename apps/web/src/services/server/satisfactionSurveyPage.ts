import type { PublicSatisfactionAnswerInput, PublicSatisfactionSurvey } from "@gestarahub/contracts";
import { apiError } from "@gestarahub/core/api-error";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { runInWorld } from "@/services/world/runWorld";
import { store } from "@/services/world/store";
import { nowIso } from "@/services/world/ops";
import type { MethodSlice } from "@/services/world/slices";
import { surveysStore } from "@/services/communication/satisfactionService";
import { cleanSurveyAnswer, surveyStatus } from "@/services/communication/satisfactionRules";
import { spaceOpenForPublic } from "./spaceStatus";
import { systemTenantContext } from "./systemContext";

/**
 * Pagina publica da pesquisa de satisfacao (/p/s/<codigo>, doc product/37):
 * mostra so o nome do espaco e grava so a resposta do convite deste codigo.
 */

const CODE_RE = /^[a-z0-9]{16,40}$/;

async function findSurvey(code: string): Promise<{ organizationId: string; spaceName: string } | null> {
  if (!CODE_RE.test(code)) return null;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("satisfaction_surveys").select("organization_id").eq("code", code).maybeSingle();
  if (!data) return null;
  const organizationId = String(data.organization_id);
  if (!(await spaceOpenForPublic(admin, organizationId))) return null;
  const { data: org } = await admin.from("organizations").select("name").eq("id", organizationId).maybeSingle();
  return { organizationId, spaceName: String(org?.name ?? "") };
}

const surveyByCode: MethodSlice = async (args, load) => {
  await load.where("satisfactionSurveys", "code", [String(args[0])]);
};

export async function loadPublicSatisfactionSurvey(code: string): Promise<PublicSatisfactionSurvey | null> {
  const found = await findSurvey(code);
  if (!found) return null;
  const { data } = await createSupabaseAdminClient()
    .from("satisfaction_surveys")
    .select("answered_at, expires_at")
    .eq("code", code)
    .maybeSingle();
  if (!data) return null;
  const status = surveyStatus({ answeredAt: data.answered_at ?? undefined, expiresAt: String(data.expires_at) }, new Date());
  return { spaceName: found.spaceName, status };
}

export async function submitPublicSatisfactionAnswer(input: PublicSatisfactionAnswerInput, meta: { ip: string }): Promise<void> {
  const answer = cleanSurveyAnswer(input.score, input.comment);
  if (!answer) {
    throw apiError("VALIDATION", "Escolha uma nota de 0 a 10.", { httpStatus: 422, fields: [{ field: "score", message: "Escolha uma nota." }] });
  }
  if (!(await checkRateLimit({ failClosed: true, key: `survey_answer:ip:${meta.ip}`, maxRequests: 20, windowSeconds: 3600 }))) {
    throw apiError("VALIDATION", "Muitas respostas deste aparelho. Aguarde alguns minutos.", { httpStatus: 429 });
  }
  const found = await findSurvey(input.code);
  if (!found) throw apiError("NOT_FOUND", "Esta pesquisa não existe.", { httpStatus: 404 });
  const ctx = await systemTenantContext(found.organizationId, "Pesquisa de satisfação");
  await runInWorld(
    ctx,
    async () => {
      const survey = surveysStore().find((s) => s.code === input.code && s.organizationId === store.organization.id);
      if (!survey) throw apiError("NOT_FOUND", "Esta pesquisa não existe.", { httpStatus: 404 });
      const status = surveyStatus(survey, new Date());
      if (status === "answered") throw apiError("CONFLICT", "Esta pesquisa já foi respondida. Obrigado!", { httpStatus: 409 });
      if (status === "expired") throw apiError("CONFLICT", "O prazo desta pesquisa acabou.", { httpStatus: 409 });
      survey.score = answer.score;
      if (answer.comment) survey.comment = answer.comment;
      survey.answeredAt = nowIso();
      survey.updatedAt = survey.answeredAt;
    },
    { fn: surveyByCode, args: [input.code], name: "public.satisfactionAnswer" },
  );
}
