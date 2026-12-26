import type {
  PublicStudentSignupInput,
  PublicStudentSignupResult,
  PublicStudentSignupView,
  StudentSignupClosedReason,
} from "@gestarahub/contracts";
import { apiError } from "@gestarahub/core/api-error";
import { dateInSpace, resolveSpaceTimeZone } from "@gestarahub/core/date";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { tierHasFeature, tierOf } from "@/lib/subscription";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { CAPTCHA_MESSAGE, verifyCaptcha } from "@/lib/security/turnstile";
import { STUDENT_SIGNUP_TERMS, studentSignupTermsText } from "@/lib/student-signup-terms";
import { runInWorld } from "@/services/world/runWorld";
import { store } from "@/services/world/store";
import { nowIso } from "@/services/world/ops";
import { auditLogService } from "@/services/audit/auditLogService";
import { clientsServiceImpl } from "@/services/clients";
import { STUDENT_SIGNUP_MAX_STUDENTS, planStudentSignup } from "@/services/clients/studentSignupRules";
import { spaceOpenForPublic } from "./spaceStatus";
import { systemTenantContext } from "./systemContext";

/**
 * Cadastro do aluno pelo link (doc product/34, 26/12/2026). Pagina publica,
 * sem login: a mesma excecao controlada da inscricao de evento (doc 24 §6),
 * so CRIA cadastros novos, nunca muda um existente, e nao devolve dado de
 * aluno. O link e de uso unico: marcado como usado antes de criar (dois envios
 * ao mesmo tempo, so um passa) e solto de novo se a gravacao falhar. Modulo so
 * do servidor (chave de servico).
 */

export const STUDENT_SIGNUP_CAPTCHA_ACTION = "student_signup";
const ACTOR = "Cadastro pelo link";

interface LinkRow {
  id: string;
  organization_id: string;
  expires_at: string;
  used_at: string | null;
  canceled_at: string | null;
}

interface SpaceRow {
  name: string;
  status: string;
  settings: { timeZone?: string; onlinePayments?: { enabled?: boolean } } | null;
  subscription: { tier?: string } | null;
}

async function findLink(code: string): Promise<LinkRow | null> {
  if (typeof code !== "string" || !/^[a-z0-9]{16,40}$/.test(code)) return null;
  const { data } = await createSupabaseAdminClient()
    .from("student_signup_links")
    .select("id, organization_id, expires_at, used_at, canceled_at")
    .eq("code", code)
    .maybeSingle();
  return (data as LinkRow | null) ?? null;
}

async function spaceOf(organizationId: string): Promise<{ space: SpaceRow; today: string } | null> {
  const admin = createSupabaseAdminClient();
  // Espaco inativo ou com a exclusao agendada: o link nao abre.
  if (!(await spaceOpenForPublic(admin, organizationId))) return null;
  const [{ data: org }, { data: unit }] = await Promise.all([
    admin.from("organizations").select("name, status, settings, subscription").eq("id", organizationId).maybeSingle(),
    admin.from("units").select("address").eq("organization_id", organizationId).limit(1).maybeSingle(),
  ]);
  if (!org) return null;
  const space = org as unknown as SpaceRow;
  const zone = resolveSpaceTimeZone(space.settings ?? undefined, unit?.address);
  return { space, today: dateInSpace(new Date(), zone) };
}

function closedReasonOf(link: LinkRow, space: SpaceRow, now: number): StudentSignupClosedReason | undefined {
  if (link.used_at) return "used";
  if (link.canceled_at) return "canceled";
  if (Date.parse(link.expires_at) <= now) return "expired";
  if (!tierHasFeature(tierOf({ subscription: space.subscription as never }), "student_signup")) return "plan";
  return undefined;
}

const cpfRequiredOf = (space: SpaceRow) => Boolean(space.settings?.onlinePayments?.enabled);

/** A pagina publica do cadastro. `null`: codigo que nao existe ou espaco fechado. */
export async function loadPublicStudentSignup(code: string): Promise<PublicStudentSignupView | null> {
  const link = await findLink(code);
  if (!link) return null;
  const found = await spaceOf(link.organization_id);
  if (!found) return null;
  const reason = closedReasonOf(link, found.space, Date.now());
  return {
    code,
    organizationName: found.space.name,
    cpfRequired: cpfRequiredOf(found.space),
    maxStudents: STUDENT_SIGNUP_MAX_STUDENTS,
    open: reason === undefined,
    ...(reason ? { closedReason: reason } : {}),
  };
}

const CLOSED_MESSAGE: Record<StudentSignupClosedReason, string> = {
  used: "Este link já foi usado. Peça um novo ao espaço.",
  expired: "Este link venceu. Peça um novo ao espaço.",
  canceled: "Este link foi cancelado. Peça um novo ao espaço.",
  plan: "Este link não está disponível. Fale com o espaço.",
};

/** Solta o link marcado como usado (a gravacao falhou): a pessoa pode enviar de novo. */
async function releaseLink(id: string): Promise<void> {
  // So este envio marcou o link, e nada foi gravado nele ainda.
  await createSupabaseAdminClient().from("student_signup_links").update({ used_at: null }).eq("id", id);
}

/**
 * Cria os cadastros pelo link. Travas: campo-armadilha, captcha, 10 envios por
 * IP por hora, tamanho dos textos (nas regras) e o link de uso unico.
 */
export async function submitPublicStudentSignup(
  input: PublicStudentSignupInput,
  meta: { ip: string; userAgent?: string },
): Promise<PublicStudentSignupResult> {
  if (input.website) throw apiError("VALIDATION", "Não foi possível concluir o cadastro.", { httpStatus: 422 });
  if (!(await checkRateLimit({ failClosed: true, key: `student_signup:ip:${meta.ip}`, maxRequests: 10, windowSeconds: 3600 }))) {
    throw apiError("VALIDATION", "Muitos envios deste aparelho. Aguarde alguns minutos.", { httpStatus: 429 });
  }
  const link = await findLink(input.code);
  if (!link) throw apiError("NOT_FOUND", "Este link de cadastro não existe.", { httpStatus: 404 });
  const found = await spaceOf(link.organization_id);
  if (!found) throw apiError("NOT_FOUND", "Este link de cadastro não existe.", { httpStatus: 404 });
  const reason = closedReasonOf(link, found.space, Date.now());
  if (reason) throw apiError("CONFLICT", CLOSED_MESSAGE[reason], { httpStatus: 409 });

  const plan = planStudentSignup(input, found.today, cpfRequiredOf(found.space));
  if (!plan.ok) throw apiError("VALIDATION", "Confira os campos.", { httpStatus: 422, fields: plan.fields });
  // Depois das regras: o erro de campo nao gasta o captcha (o widget renova o token).
  if (!(await verifyCaptcha(input.captchaToken, meta.ip === "127.0.0.1" ? undefined : meta.ip, STUDENT_SIGNUP_CAPTCHA_ACTION))) {
    throw apiError("VALIDATION", CAPTCHA_MESSAGE, { httpStatus: 422 });
  }

  // Uso unico: marca antes de criar; so um envio passa.
  const admin = createSupabaseAdminClient();
  const { data: claimed } = await admin
    .from("student_signup_links")
    .update({ used_at: new Date().toISOString() })
    .eq("id", link.id)
    .is("used_at", null)
    .is("canceled_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();
  if (!claimed) throw apiError("CONFLICT", CLOSED_MESSAGE.used, { httpStatus: 409 });

  const at = nowIso();
  const evidence = {
    method: "student_signup_link",
    termsVersion: STUDENT_SIGNUP_TERMS.version,
    text: studentSignupTermsText(input.who),
    ...(input.acceptWhatsapp ? { whatsappText: STUDENT_SIGNUP_TERMS.whatsapp } : {}),
    acceptedAt: at,
    acceptedBy: plan.adultName,
    who: input.who,
    ip: meta.ip,
    ...(meta.userAgent ? { userAgent: meta.userAgent.slice(0, 200) } : {}),
    whatsapp: Boolean(input.acceptWhatsapp),
  };

  let studentIds: string[];
  try {
    const ctx = await systemTenantContext(link.organization_id, ACTOR);
    studentIds = await runInWorld(ctx, async () => {
      // O plano pode ter mudado entre abrir a pagina e enviar.
      if (!tierHasFeature(tierOf(store.organization), "student_signup")) {
        throw apiError("CONFLICT", CLOSED_MESSAGE.plan, { httpStatus: 409 });
      }
      const ids: string[] = [];
      for (const planned of plan.students) {
        const created = await clientsServiceImpl.create({
          name: planned.name,
          birthDate: planned.birthDate,
          ...(planned.phone ? { phone: planned.phone } : {}),
          ...(planned.email ? { email: planned.email } : {}),
          ...(planned.cpf ? { cpf: planned.cpf } : {}),
          ...(planned.guardians ? { guardians: planned.guardians } : {}),
          ...(planned.address ? { address: planned.address } : {}),
          status: "active",
          whatsappConsentStatus: input.acceptWhatsapp ? "granted" : "unknown",
        });
        const stored = store.clients.find((c) => c.id === created.id)!;
        stored.signupSource = "link";
        // Quem autorizou foi a propria pessoa, na pagina (nao a equipe).
        if (input.acceptWhatsapp) {
          stored.whatsappConsentBy = planned.kind === "minor" ? `${plan.adultName} (responsável, no cadastro pelo link)` : "O próprio aluno, no cadastro pelo link";
        }
        if (planned.kind === "minor") {
          stored.minorConsentStatus = "confirmed_whatsapp";
          stored.minorConsentAt = at;
          stored.minorConsentBy = plan.adultName;
          stored.minorConsentEvidence = evidence;
        }
        const given = [
          planned.kind === "minor" ? `autorização de ${plan.adultName} para o aluno menor` : null,
          input.acceptWhatsapp ? "aceite de mensagens no WhatsApp" : null,
        ].filter(Boolean);
        if (given.length) {
          auditLogService.record({
            action: "updated",
            target: { type: "client", id: created.id, label: planned.name },
            predicate: `registrou ${given.join(" e ")} de ${planned.name}, dados no cadastro pelo link`,
            security: true,
          });
        }
        ids.push(created.id);
      }
      return ids;
    });
  } catch (error) {
    await releaseLink(link.id).catch(() => undefined);
    throw error;
  }

  // Prova do aceite e os alunos criados ficam na linha do link (so ids e o aceite).
  await admin.from("student_signup_links").update({ student_ids: studentIds, evidence }).eq("id", link.id);
  return { created: studentIds.length };
}
