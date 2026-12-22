"use server";

import { spaceOpenForPublic } from "../server/spaceStatus";
import { withErrorScope } from "@/lib/log";

import { requireTenant } from "@/services/server/tenant";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/features/auth/get-current-user";
import { computeTermsDocumentHash } from "./consentShared";
import { maskBirthDate, maskPersonName } from "@gestarahub/core/privacy";
import { recordServerAudit, recordSystemAudit, userActor } from "@/services/server/systemAudit";
import { signMinorConsentToken, verifyMinorConsentToken } from "@/lib/security/minor-consent-token";

/** Aviso quando o link venceu ou foi alterado. */
const LINK_EXPIRED = "Este link venceu. Peça um novo ao espaço.";

/**
 * Autorizacao do responsavel pelo aluno menor (LGPD art. 14): pelo link, no papel e a pagina publica.
 */

export interface ConfirmMinorConsentInput {
  /** Codigo do link (lib/security/minor-consent-token), nunca o id do aluno. */
  token: string;
  guardianName?: string;
  guardianPhone?: string;
  relationship?: string;
}

/**
 * Registra a confirmação de consentimento de menor efetuada diretamente pelo responsável
 * através do link público no WhatsApp, capturando IP, User-Agent e carimbo temporal UTC.
 * Atende o Artigo 14 da Lei 13.709/2018 (LGPD).
 */
export async function confirmMinorConsentAction(
  input: ConfirmMinorConsentInput,
): Promise<{ success: boolean; error?: string }> {
  return withErrorScope(async () => {
    const headerList = await headers();
    // Na Vercel o IP confiavel e o do cabecalho dela; o x-forwarded-for vem do pedido.
    const rawIp =
      headerList.get("x-vercel-forwarded-for") ||
      headerList.get("x-forwarded-for") ||
      headerList.get("x-real-ip") ||
      "127.0.0.1";
    const ipAddress = rawIp.split(",")[0].trim();
    const userAgent = headerList.get("user-agent") || "unknown";

    // Pagina publica (auditoria de 30/10/2026): limite por IP, so registra o que
    // ainda esta pendente (nao sobrescreve uma autorizacao dada) e texto com tamanho maximo.
    if (!(await checkRateLimit({ failClosed: true, key: `minor_consent:${ipAddress}`, maxRequests: 10, windowSeconds: 3600 }))) {
      return { success: false, error: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };
    }
    const optionalText = (value: unknown) => value === undefined || value === null || typeof value === "string";
    if (!optionalText(input.guardianName) || !optionalText(input.guardianPhone) || !optionalText(input.relationship)) {
      return { success: false, error: "Confira os dados digitados." };
    }
    const tooLong = (value: string | undefined, max: number) => (value ?? "").trim().length > max;
    if (tooLong(input.guardianName, 120) || tooLong(input.guardianPhone, 20) || tooLong(input.relationship, 60)) {
      return { success: false, error: "Confira os dados digitados." };
    }
    const link = verifyMinorConsentToken(input?.token);
    if (!link.ok) return { success: false, error: link.reason === "expired" ? LINK_EXPIRED : "Aluno não encontrado." };

    const adminClient = createSupabaseAdminClient();

    const { data: student, error: studentErr } = await adminClient
      .from("clients")
      .select("id, organization_id, name, guardians, minor_consent_status")
      .eq("id", link.studentId)
      .maybeSingle();

    if (studentErr || !student || !(await spaceOpenForPublic(adminClient, String(student.organization_id)))) {
      return { success: false, error: "Aluno não encontrado." };
    }
    if (student.minor_consent_status === "confirmed_whatsapp" || student.minor_consent_status === "confirmed_paper") {
      return { success: false, error: "A autorização deste aluno já está registrada." };
    }
    // So quem o espaco marcou como pendente (revisao de 21/12/2026): um id de
    // aluno adulto nao vira "autorizado pelo responsavel".
    if (student.minor_consent_status !== "pending") {
      return { success: false, error: "Aluno não encontrado." };
    }

    const acceptedAt = new Date().toISOString();
    const guardiansList = Array.isArray(student.guardians) ? student.guardians : [];
    const guardianName =
      input.guardianName ||
      (guardiansList[0] as { name?: string })?.name ||
      "Responsável Legal";

    const documentHash = computeTermsDocumentHash(
      "minor-consent-v1.0",
      `Autorização de Matrícula e Tratamento de Dados de Menor (Art. 14 da LGPD) - Aluno ${student.name} - Responsável ${guardianName}`,
    );

    const metadata = {
      studentId: student.id,
      studentName: student.name,
      guardianName,
      guardianPhone: input.guardianPhone,
      relationship: input.relationship,
      channel: "whatsapp_online",
    };

    // 1. Grava evidência probatória em legal_consents
    await adminClient.from("legal_consents").insert({
      organization_id: student.organization_id,
      user_id: `guardian-${student.id}`,
      consent_type: "minor_guardian",
      terms_version: "minor-consent-v1.0",
      ip_address: ipAddress,
      user_agent: userAgent,
      document_hash: documentHash,
      metadata,
    });

    // 2. Atualiza status no registro do aluno
    await adminClient
      .from("clients")
      .update({
        minor_consent_status: "confirmed_whatsapp",
        minor_consent_at: acceptedAt,
        minor_consent_by: guardianName,
        minor_consent_evidence: {
          ipAddress,
          userAgent,
          method: "whatsapp_online",
          acceptedAt,
        },
      })
      .eq("id", student.id)
      .eq("minor_consent_status", "pending");

    // Auditoria (07/12/2026): a autorizacao do responsavel aparece na Auditoria do espaco.
    await recordSystemAudit(adminClient, "system", {
      organizationId: String(student.organization_id),
      action: "updated",
      target: { type: "client", id: String(student.id), label: String(student.name) },
      predicate: `registrou a autorização de ${guardianName} para o aluno menor ${student.name}, dada pelo link enviado ao responsável`,
      security: true,
    });

    return { success: true };
  });
}

/**
 * Registra que o responsável assinou fisicamente uma ficha de matrícula / termo em papel no balcão.
 */
export async function confirmPaperMinorConsentAction(
  studentId: string,
  guardianName?: string,
): Promise<{ success: boolean; error?: string }> {
  return withErrorScope(async () => {
    // Quem registra vem da sessao do Supabase, com permissao de alunos, e so no
    // aluno do proprio espaco (antes: qualquer aluno de qualquer espaco, so com o
    // cookie do app; auditoria de 30/10/2026).
    let ctx: Awaited<ReturnType<typeof requireTenant>>;
    try {
      ctx = await requireTenant();
      ctx.require("clients:manage");
    } catch {
      return { success: false, error: "Não autorizado." };
    }
    const currentUser = await getCurrentUser();

    const adminClient = createSupabaseAdminClient();
    const acceptedAt = new Date().toISOString();

    const { data: updated, error } = await adminClient
      .from("clients")
      .update({
        minor_consent_status: "confirmed_paper",
        minor_consent_at: acceptedAt,
        minor_consent_by: (typeof guardianName === "string" ? guardianName.trim().slice(0, 120) : "") || "Responsável (termo em papel)",
        minor_consent_evidence: {
          recordedByUserId: ctx.userId,
          recordedByUserName: currentUser?.name ?? "",
          method: "paper",
          acceptedAt,
        },
      })
      .eq("id", studentId)
      .eq("organization_id", ctx.organizationId)
      // Nao troca uma autorizacao dada pelo link do responsavel (revisao de 21/12/2026).
      .neq("minor_consent_status", "confirmed_whatsapp")
      .select("id, name");

    if (error || !updated || updated.length === 0) return { success: false, error: "Aluno não encontrado." };
    const name = String(updated[0].name ?? "aluno");
    await recordServerAudit(adminClient, {
      organizationId: ctx.organizationId,
      actor: await userActor(adminClient, ctx),
      action: "updated",
      target: { type: "client", id: studentId, label: name },
      predicate: `registrou a autorização em papel do responsável${guardianName ? ` ${guardianName}` : ""} para o aluno menor ${name}`,
      security: true,
    });
    return { success: true };
  });
}

/**
 * Desfaz o registro presencial em papel de um aluno menor, voltando o status para 'pending'.
 * Apenas permitido se o status atual for 'confirmed_paper'.
 */
export async function revokePaperMinorConsentAction(
  studentId: string,
): Promise<{ success: boolean; error?: string }> {
  return withErrorScope(async () => {
    let ctx: Awaited<ReturnType<typeof requireTenant>>;
    try {
      ctx = await requireTenant();
      ctx.require("clients:manage");
    } catch {
      return { success: false, error: "Não autorizado." };
    }

    const adminClient = createSupabaseAdminClient();
    // O que existia antes vai para a Auditoria: desfazer apaga a evidencia do aluno.
    const { data: before } = await adminClient
      .from("clients")
      .select("name, minor_consent_at, minor_consent_by")
      .eq("id", studentId)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();

    const { data: updated, error } = await adminClient
      .from("clients")
      .update({
        minor_consent_status: "pending",
        minor_consent_at: null,
        minor_consent_by: null,
        minor_consent_evidence: null,
      })
      .eq("id", studentId)
      .eq("organization_id", ctx.organizationId)
      .eq("minor_consent_status", "confirmed_paper")
      .select("id");

    if (error || !updated || updated.length === 0) {
      return {
        success: false,
        error: "Não foi possível desfazer. O registro não foi encontrado ou não é um termo em papel.",
      };
    }
    const name = String(before?.name ?? "aluno");
    const was = [before?.minor_consent_by, before?.minor_consent_at ? new Date(String(before.minor_consent_at)).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null]
      .filter(Boolean)
      .join(", ");
    await recordServerAudit(adminClient, {
      organizationId: ctx.organizationId,
      actor: await userActor(adminClient, ctx),
      action: "updated",
      target: { type: "client", id: studentId, label: name },
      predicate: `desfez a autorização em papel do responsável pelo aluno menor ${name}`,
      changes: [{ field: "minorConsent", label: "Autorização do responsável", before: `Termo em papel${was ? ` (${was})` : ""}`, after: "Pendente" }],
      security: true,
    });
    return { success: true };
  });
}

/**
 * Consulta pública para a página de autorização aberta pelo pai no celular.
 */
/**
 * Dados do termo publico do responsavel (/consent/minor/<aluno>), aberto sem
 * login por quem tiver o link: tudo mascarado no servidor (doc product/24,
 * "Rotas publicas"). O nome inteiro, a data de nascimento e o telefone nunca
 * vao para a pagina.
 */
export async function getPublicMinorConsentDetailsAction(token: string): Promise<{
  success: boolean;
  /** O link venceu (30 dias): a pagina pede um novo ao espaco. */
  expired?: boolean;
  student?: {
    /** Mascarado: "Gabi S." */
    name: string;
    /** So o ano: "**\/**\/2015". */
    birthDateMasked?: string;
    /** Responsaveis cadastrados, so o nome mascarado (para quem assina se reconhecer). */
    guardians?: Array<{ nameMasked: string; relationship?: string }>;
    minorConsentStatus?: string;
    organizationName: string;
  };
  error?: string;
}> {
  return withErrorScope(async () => {
    const link = verifyMinorConsentToken(token);
    if (!link.ok) return { success: false, expired: link.reason === "expired", error: link.reason === "expired" ? LINK_EXPIRED : "Aluno não encontrado." };
    const adminClient = createSupabaseAdminClient();
    const { data: student, error } = await adminClient
      .from("clients")
      .select("id, organization_id, name, birth_date, guardians, minor_consent_status")
      .eq("id", link.studentId)
      .maybeSingle();

    if (error || !student || !(await spaceOpenForPublic(adminClient, String(student.organization_id)))) {
      return { success: false, error: "Aluno não encontrado." };
    }

    const { data: org } = await adminClient
      .from("organizations")
      .select("name")
      .eq("id", student.organization_id)
      .maybeSingle();

    const guardiansList = Array.isArray(student.guardians)
      ? (student.guardians as Array<{ name?: string; relationship?: string }>)
      : [];

    return {
      success: true,
      student: {
        name: maskPersonName(String(student.name ?? "")),
        birthDateMasked: maskBirthDate(student.birth_date ? String(student.birth_date) : undefined),
        guardians: guardiansList
          .filter((g) => g?.name)
          .map((g) => ({ nameMasked: maskPersonName(g.name), ...(g.relationship ? { relationship: g.relationship } : {}) })),
        minorConsentStatus: student.minor_consent_status as string,
        organizationName: org?.name || "Espaço de Aulas",
      },
    };
  });
}

/**
 * Link assinado da autorizacao do responsavel (22/12/2026), pedido pela tela
 * na hora de enviar: vale 30 dias e so sai para aluno do proprio espaco com a
 * autorizacao pendente.
 */
export async function getMinorConsentLinkAction(studentId: string): Promise<{ url?: string; error?: string }> {
  return withErrorScope(async () => {
    let ctx: Awaited<ReturnType<typeof requireTenant>>;
    try {
      ctx = await requireTenant();
      ctx.require("clients:view", "clients:view_own");
    } catch {
      return { error: "Não autorizado." };
    }
    if (typeof studentId !== "string" || studentId.length > 100) return { error: "Aluno não encontrado." };
    const { data: student } = await createSupabaseAdminClient()
      .from("clients")
      .select("id, minor_consent_status")
      .eq("id", studentId)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();
    if (!student) return { error: "Aluno não encontrado." };
    if (student.minor_consent_status !== "pending") return { error: "A autorização deste aluno já está registrada." };
    const headerList = await headers();
    const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
    const proto = headerList.get("x-forwarded-proto") ?? "https";
    const base = process.env.NEXT_PUBLIC_APP_URL || (host ? `${proto}://${host}` : "");
    return { url: `${base.replace(/\/+$/, "")}/consent/minor/${signMinorConsentToken(String(student.id))}` };
  });
}
