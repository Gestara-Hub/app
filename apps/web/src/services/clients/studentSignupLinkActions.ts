"use server";

import { randomBytes } from "node:crypto";
import type { StudentSignupLink } from "@gestarahub/contracts";
import { apiError } from "@gestarahub/core/api-error";
import { withErrorScope } from "@/lib/log";
import { studentSignupPageUrl } from "@/lib/payment-page";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { tierHasFeature, tierOf } from "@/lib/subscription";
import { recordServerAudit, userActor } from "@/services/server/systemAudit";
import { requireTenant } from "@/services/server/tenant";
import { STUDENT_SIGNUP_LINK_DAYS, newSignupCode } from "./studentSignupRules";

/**
 * Links de cadastro do aluno, do lado da equipe (doc product/34): gerar, ver os
 * ultimos e cancelar. Quem cadastra alunos (`clients:manage`), no Plano
 * Profissional. A tabela so e lida pela chave de servico; o espaco vem da sessao.
 */

interface LinkRow {
  id: string;
  code: string;
  created_at: string;
  expires_at: string;
  created_by_name: string | null;
  used_at: string | null;
  canceled_at: string | null;
  student_ids: string[] | null;
}

const LINK_FIELDS = "id, code, created_at, expires_at, created_by_name, used_at, canceled_at, student_ids";

function viewOf(row: LinkRow, now: number): StudentSignupLink {
  const created = row.student_ids?.length ?? 0;
  const status: StudentSignupLink["status"] = row.used_at
    ? "used"
    : row.canceled_at
      ? "canceled"
      : Date.parse(row.expires_at) <= now
        ? "expired"
        : "open";
  return {
    id: row.id,
    code: row.code,
    url: studentSignupPageUrl(row.code),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    ...(row.created_by_name ? { createdByName: row.created_by_name } : {}),
    status,
    ...(row.used_at ? { usedAt: row.used_at } : {}),
    studentsCreated: created,
  };
}

async function requireSignupTenant() {
  const tenant = await requireTenant();
  tenant.require("clients:manage");
  const admin = createSupabaseAdminClient();
  const { data: org } = await admin.from("organizations").select("subscription").eq("id", tenant.organizationId).maybeSingle();
  if (!tierHasFeature(tierOf({ subscription: org?.subscription as never }), "student_signup")) {
    throw apiError("FORBIDDEN", "O cadastro pelo link é do Plano Profissional.", { httpStatus: 403 });
  }
  return { tenant, admin };
}

/** Gera um link de uso unico, que vale 3 dias. */
export async function createStudentSignupLinkAction(): Promise<StudentSignupLink> {
  return withErrorScope(async () => {
    const { tenant, admin } = await requireSignupTenant();
    if (!(await checkRateLimit({ failClosed: true, key: `student_signup:create:${tenant.organizationId}`, maxRequests: 60, windowSeconds: 3600 }))) {
      throw apiError("VALIDATION", "Muitos links gerados agora. Aguarde alguns minutos.", { httpStatus: 429 });
    }
    const actor = await userActor(admin, tenant);
    const expires = new Date(Date.now() + STUDENT_SIGNUP_LINK_DAYS * 24 * 60 * 60 * 1000);
    const { data, error } = await admin
      .from("student_signup_links")
      .insert({
        organization_id: tenant.organizationId,
        code: newSignupCode((size) => randomBytes(size)),
        created_by: tenant.userId,
        created_by_name: actor.name.slice(0, 120),
        expires_at: expires.toISOString(),
      })
      .select(LINK_FIELDS)
      .single();
    if (error || !data) throw error ?? new Error("Link de cadastro não gravado.");
    await recordServerAudit(admin, {
      organizationId: tenant.organizationId,
      actor,
      action: "created",
      target: { type: "settings", id: String(data.id), label: "Link de cadastro de aluno" },
      predicate: "gerou um link de cadastro de aluno",
    });
    return viewOf(data as LinkRow, Date.now());
  });
}

/** Os ultimos links do espaco (para ver o que esta aberto e cancelar). */
export async function listStudentSignupLinksAction(): Promise<StudentSignupLink[]> {
  return withErrorScope(async () => {
    const { tenant, admin } = await requireSignupTenant();
    const { data, error } = await admin
      .from("student_signup_links")
      .select(LINK_FIELDS)
      .eq("organization_id", tenant.organizationId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    const now = Date.now();
    return ((data ?? []) as LinkRow[]).map((row) => viewOf(row, now));
  });
}

/** Cancela um link ainda nao usado. */
export async function cancelStudentSignupLinkAction(id: string): Promise<void> {
  return withErrorScope(async () => {
    const { tenant, admin } = await requireSignupTenant();
    if (typeof id !== "string" || !id) throw apiError("VALIDATION", "Link não encontrado.", { httpStatus: 422 });
    const { data, error } = await admin
      .from("student_signup_links")
      .update({ canceled_at: new Date().toISOString() })
      .eq("id", id)
      .eq("organization_id", tenant.organizationId)
      .is("used_at", null)
      .is("canceled_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw apiError("CONFLICT", "Este link já foi usado ou cancelado.", { httpStatus: 409 });
    await recordServerAudit(admin, {
      organizationId: tenant.organizationId,
      actor: await userActor(admin, tenant),
      action: "updated",
      target: { type: "settings", id, label: "Link de cadastro de aluno" },
      predicate: "cancelou um link de cadastro de aluno",
    });
  });
}
