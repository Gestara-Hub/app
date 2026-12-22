"use server";

import { likeExact } from "@/lib/supabase/like";
import { activeUserLinkedTo, isProfessionalUniqueViolation, professionalTakenMessage } from "./professionalLink";
import { randomBytes, randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendOrganizationInvitationEmail } from "@/lib/email/ses";
import { userProfileLabel } from "@/lib/labels";
import type { CreateUser, UserProfile, UserView } from "@gestarahub/contracts";
import {
  INVITE_LIMIT_ERROR,
  SEVEN_DAYS_MS,
  guard,
  hashToken,
  inviteLimitReached,
  invalidUserPayload,
  resolveAppBaseUrl,
} from "./userActionsShared";
import { logError, withErrorScope } from "@/lib/log";
import { auditUserAction } from "./usersAudit";
import { requireTenant } from "../server/tenant";

/**
 * Convite de usuario: criar com convite e reenviar.
 */

/**
 * Gera o convite de 7 dias e envia o e-mail. Se o e-mail nao sai, o convite e
 * revogado (nao vale) e `error` diz o motivo; o usuario fica criado e
 * "Reenviar convite" na lista tenta de novo.
 */
async function issueInvitation(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  input: {
    organizationId: string;
    organizationName: string;
    userId: string;
    email: string;
    name: string;
    profile: UserProfile;
    professionalId: string | null;
  },
): Promise<{ sent: boolean; error?: string }> {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SEVEN_DAYS_MS).toISOString();

  const { error: inviteInsertErr } = await admin.from("organization_invitations").insert({
    organization_id: input.organizationId,
    user_id: input.userId,
    email: input.email,
    name: input.name,
    profile: input.profile,
    professional_id: input.professionalId,
    token_hash: tokenHash,
    status: "pending",
    expires_at: expiresAt,
  });
  if (inviteInsertErr) {
    logError("[usersBackend] Erro ao criar convite:", inviteInsertErr);
    return { sent: false, error: "Não foi possível gerar o convite." };
  }

  const baseUrl = await resolveAppBaseUrl();
  const emailRes = await sendOrganizationInvitationEmail({
    organizationId: input.organizationId,
    toEmail: input.email,
    toName: input.name,
    organizationName: input.organizationName,
    profileLabel: userProfileLabel(input.profile),
    inviteUrl: `${baseUrl}/accept-invite?token=${rawToken}`,
    expiresInDays: 7,
  });
  if (emailRes.ok) return { sent: true };
  await admin.from("organization_invitations").update({ status: "revoked" }).eq("token_hash", tokenHash);
  return { sent: false, error: emailRes.error };
}

/**
 * Cria um usuário no Supabase e opcionalmente gera o token e envia o e-mail de convite.
 */
export async function createUserAndInviteAction(
  organizationId: string,
  payload: CreateUser,
  sendInvite = true,
): Promise<{
  success: boolean;
  user?: UserView;
  error?: string;
  field?: "email" | "professionalId";
  /** Convite pedido e e-mail enviado. Falhou: `inviteError` diz o motivo e o usuario fica criado. */
  inviteSent?: boolean;
  inviteError?: string;
}> {
  return withErrorScope(async () => {
    const denied = await guard(organizationId, { manage: true, targetProfile: payload.profile });
    if (denied) return { success: false, error: denied };
    const invalid = await invalidUserPayload(organizationId, payload, { partial: false });
    if (invalid) return { success: false, ...invalid };
    if (sendInvite && (await inviteLimitReached(organizationId))) return { success: false, error: INVITE_LIMIT_ERROR };
    try {
      const admin = createSupabaseAdminClient();
      const normalizedEmail = payload.email.trim().toLowerCase();

      // 1. Verifica se já existe usuário com este e-mail nesta organização
      const { data: existing } = await admin
        .from("users")
        .select("id")
        .eq("organization_id", organizationId)
        .ilike("email", likeExact(normalizedEmail))
        .maybeSingle();

      if (existing) {
        return {
          success: false,
          error: "Já existe um usuário com este e-mail.",
        };
      }

      // 2. Busca dados da organização para o e-mail
      const { data: orgData } = await admin
        .from("organizations")
        .select("name")
        .eq("id", organizationId)
        .single();

      // Um instrutor tem no maximo um usuario ativo (professionalLink.ts, migracao 89).
      if (payload.professionalId && (payload.status ?? "active") === "active") {
        const clash = await activeUserLinkedTo(admin, organizationId, payload.professionalId);
        if (clash) return { success: false, error: professionalTakenMessage(clash, false), field: "professionalId" };
      }

      const organizationName = orgData?.name || "Sua Organização";
      const userId = randomUUID();

      // 3. Insere o usuário em public.users
      const { data: insertedUser, error: insertUserErr } = await admin
        .from("users")
        .insert({
          id: userId,
          organization_id: organizationId,
          name: payload.name.trim(),
          email: normalizedEmail,
          profile: payload.profile,
          professional_id: payload.professionalId || null,
          status: payload.status || "active",
        })
        .select()
        .single();

      if (isProfessionalUniqueViolation(insertUserErr)) {
        return { success: false, error: "Este profissional acabou de ser ligado a outro usuário. Atualize a tela e confira.", field: "professionalId" };
      }
      if (insertUserErr || !insertedUser) {
        logError("[usersBackend] Erro ao inserir usuário:", insertUserErr);
        return {
          success: false,
          error: "Não foi possível criar o usuário no banco de dados.",
        };
      }

      // Auditoria no servidor (07/12/2026); antes so o navegador registrava.
      await auditUserAction({
        action: "created",
        user: { id: userId, name: payload.name.trim(), profile: payload.profile },
        predicate: `criou o usuário ${payload.name.trim()} (${userProfileLabel(payload.profile)})${sendInvite ? " com convite por e-mail" : ""}`,
      });

      let hasPendingInvite = false;
      let inviteSent = false;
      let inviteError: string | undefined;

      // 4. Se solicitado, gera convite e envia e-mail
      if (sendInvite) {
        const res = await issueInvitation(admin, {
          organizationId,
          organizationName,
          userId,
          email: normalizedEmail,
          name: payload.name.trim(),
          profile: payload.profile,
          professionalId: payload.professionalId || null,
        });
        inviteSent = res.sent;
        inviteError = res.error;
        hasPendingInvite = true;
      }

      // Busca profissional se houver
      let profView: { id: string; name: string; status: "active" | "inactive" } | undefined;
      if (payload.professionalId) {
        const { data: profData } = await admin
          .from("professionals")
          .select("id, name, status")
          .eq("id", payload.professionalId)
          .maybeSingle();
        if (profData) {
          profView = { id: profData.id, name: profData.name, status: profData.status };
        }
      }

      const userView: UserView = {
        id: insertedUser.id,
        organizationId: insertedUser.organization_id,
        name: insertedUser.name,
        email: insertedUser.email,
        profile: insertedUser.profile as UserProfile,
        professionalId: insertedUser.professional_id || undefined,
        professional: profView,
        status: insertedUser.status,
        pendingInvite: hasPendingInvite,
        createdAt: insertedUser.created_at,
        updatedAt: insertedUser.updated_at,
      };

      return { success: true, user: userView, inviteSent, inviteError };
    } catch (err) {
      logError("[usersBackend] Erro inesperado em createUserAndInviteAction:", err);
      return {
        success: false,
        error: "Ocorreu um erro ao cadastrar e convidar o usuário.",
      };
    }
  });
}

/**
 * Reenvia o e-mail de convite para um usuário com convite pendente.
 */
export async function resendInvitationAction(
  organizationId: string,
  userId: string,
): Promise<{ success: boolean; error?: string }> {
  return withErrorScope(async () => {
    const denied = await guard(organizationId, { manage: true, targetUserId: userId, targetProfile: "attendant" });
    if (denied) return { success: false, error: denied };
    try {
      const admin = createSupabaseAdminClient();

      const [userRes, orgRes] = await Promise.all([
        admin
          .from("users")
          .select("*")
          .eq("id", userId)
          .eq("organization_id", organizationId)
          .single(),
        admin
          .from("organizations")
          .select("name")
          .eq("id", organizationId)
          .single(),
      ]);

      if (!userRes.data) {
        return { success: false, error: "Usuário não encontrado." };
      }

      const user = userRes.data;
      const organizationName = orgRes.data?.name || "Sua Organização";
      // Acesso ja ativado ou pessoa inativa: nao manda convite (revisao de 21/12/2026).
      if (user.auth_user_id) return { success: false, error: "Esta pessoa já ativou o acesso." };
      if (user.status === "inactive") return { success: false, error: "Reative a pessoa antes de reenviar o convite." };
      if (await inviteLimitReached(organizationId)) return { success: false, error: INVITE_LIMIT_ERROR };

      // Gera novo token de 7 dias
      const rawToken = randomBytes(32).toString("hex");
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + SEVEN_DAYS_MS).toISOString();

      const { error: inviteInsertErr } = await admin.from("organization_invitations").insert({
        organization_id: organizationId,
        user_id: userId,
        email: user.email,
        name: user.name,
        profile: user.profile,
        professional_id: user.professional_id || null,
        token_hash: tokenHash,
        status: "pending",
        expires_at: expiresAt,
      });

      if (inviteInsertErr) {
        logError("[usersBackend] Erro ao criar convite:", inviteInsertErr);
        return { success: false, error: "Não foi possível gerar o convite." };
      }

      const baseUrl = await resolveAppBaseUrl();
      const inviteUrl = `${baseUrl}/accept-invite?token=${rawToken}`;

      const emailRes = await sendOrganizationInvitationEmail({
        organizationId,
        toEmail: user.email,
        toName: user.name,
        organizationName,
        profileLabel: userProfileLabel(user.profile as UserProfile),
        inviteUrl,
        expiresInDays: 7,
      });

      if (!emailRes.ok) {
        // O e-mail nao saiu: o convite novo nao vale e o anterior segue valendo.
        await admin.from("organization_invitations").update({ status: "revoked" }).eq("token_hash", tokenHash);
        return { success: false, error: emailRes.error };
      }

      // Enviado: so agora revoga os convites anteriores pendentes.
      await admin
        .from("organization_invitations")
        .update({ status: "revoked" })
        .eq("organization_id", organizationId)
        .eq("user_id", userId)
        .eq("status", "pending")
        .neq("token_hash", tokenHash);

      await auditUserAction({
        action: "updated",
        user: { id: userId, name: String(user.name ?? "Usuário"), profile: (user.profile as UserProfile) ?? "attendant" },
        predicate: `reenviou o convite de acesso para ${String(user.name ?? "o usuário")}`,
      });
      return { success: true };
    } catch (err) {
      logError("[usersBackend] Erro ao reenviar convite:", err);
      return { success: false, error: "Não foi possível reenviar o convite." };
    }
  });
}

/**
 * "Trocar e-mail" (12/12/2026, doc technical/17 §"Perdi o acesso ao meu e-mail"):
 * a pessoa perdeu o e-mail de uma conta ja ativada. O e-mail de acesso nao muda
 * (regra de seguranca), entao o dono ou o gerente inativa o acesso antigo e
 * convida o e-mail novo com o mesmo nome, perfil e profissional. Turmas, aulas
 * e dados do profissional ficam no profissional e seguem iguais; a Auditoria do
 * login antigo fica com o usuario inativo. Convite pendente nao passa por aqui
 * (o e-mail muda na edicao) e ninguem troca o proprio e-mail por aqui (menu da
 * conta, com codigo no e-mail atual).
 */
export async function replaceUserEmailAction(
  organizationId: string,
  userId: string,
  newEmail: string,
): Promise<{
  success: boolean;
  user?: UserView;
  error?: string;
  inviteSent?: boolean;
  inviteError?: string;
}> {
  return withErrorScope(async () => {
    const denied = await guard(organizationId, { manage: true, targetUserId: userId, targetProfile: "attendant" });
    if (denied) return { success: false, error: denied };
    try {
      const ctx = await requireTenant();
      if (ctx.userId === userId) {
        return { success: false, error: "Para trocar o seu e-mail, use E-mail de acesso no menu da sua conta." };
      }
      const admin = createSupabaseAdminClient();
      const normalizedEmail = String(newEmail ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return { success: false, error: "Informe um e-mail válido." };
      }
      const { disposableEmailError } = await import("@/lib/security/disposable-email");
      const disposable = await disposableEmailError(normalizedEmail);
      if (disposable) return { success: false, error: disposable };

      const [currentRes, duplicateRes, orgRes] = await Promise.all([
        admin
          .from("users")
          .select("id, name, email, profile, professional_id, status, auth_user_id")
          .eq("id", userId)
          .eq("organization_id", organizationId)
          .maybeSingle(),
        admin
          .from("users")
          .select("id")
          .eq("organization_id", organizationId)
          .ilike("email", likeExact(normalizedEmail))
          .limit(1),
        admin.from("organizations").select("name").eq("id", organizationId).single(),
      ]);
      const current = currentRes.data;
      if (!current) return { success: false, error: "Usuário não encontrado." };
      if (current.status !== "active") return { success: false, error: "Só dá para trocar o e-mail de um usuário ativo." };
      if (!current.auth_user_id) {
        return { success: false, error: "O convite ainda não foi aceito: troque o e-mail em Editar." };
      }
      if (String(current.email).toLowerCase() === normalizedEmail) {
        return { success: false, error: "Informe um e-mail diferente do atual." };
      }
      if (duplicateRes.data?.length) return { success: false, error: "Já existe um usuário com este e-mail." };

      // 1. Inativa o acesso antigo (libera o profissional: um usuario ativo por profissional).
      await admin
        .from("organization_invitations")
        .update({ status: "revoked" })
        .eq("organization_id", organizationId)
        .eq("user_id", userId)
        .eq("status", "pending");
      const { error: inactivateErr } = await admin
        .from("users")
        .update({ status: "inactive" })
        .eq("id", userId)
        .eq("organization_id", organizationId);
      if (inactivateErr) {
        logError("[usersBackend] Erro ao inativar o acesso antigo:", inactivateErr);
        return { success: false, error: "Não foi possível trocar o e-mail." };
      }

      // 2. Cria o acesso novo com o mesmo nome, perfil e profissional.
      const newUserId = randomUUID();
      const profile = current.profile as UserProfile;
      const name = String(current.name);
      const professionalId = (current.professional_id as string | null) ?? null;
      const { data: inserted, error: insertErr } = await admin
        .from("users")
        .insert({
          id: newUserId,
          organization_id: organizationId,
          name,
          email: normalizedEmail,
          profile,
          professional_id: professionalId,
          status: "active",
        })
        .select()
        .single();
      if (insertErr || !inserted) {
        // Desfaz: o acesso antigo volta como estava.
        await admin.from("users").update({ status: "active" }).eq("id", userId).eq("organization_id", organizationId);
        logError("[usersBackend] Erro ao criar o acesso novo:", insertErr);
        return { success: false, error: "Não foi possível trocar o e-mail." };
      }

      // 3. Convite para o e-mail novo. Se o e-mail nao sai, o usuario novo fica
      // com "Convite pendente" e "Reenviar convite" tenta de novo.
      const invite = await issueInvitation(admin, {
        organizationId,
        organizationName: orgRes.data?.name || "Sua Organização",
        userId: newUserId,
        email: normalizedEmail,
        name,
        profile,
        professionalId,
      });

      const change = [{ field: "email", label: "E-mail de acesso", before: String(current.email), after: normalizedEmail }];
      await auditUserAction({
        action: "inactivated",
        user: { id: userId, name, profile },
        predicate: `trocou o e-mail de acesso de ${name}: inativou o acesso antigo e convidou o e-mail novo`,
        changes: change,
      });
      await auditUserAction({
        action: "created",
        user: { id: newUserId, name, profile },
        predicate: `criou o acesso novo de ${name} (${userProfileLabel(profile)}) com convite por e-mail, na troca de e-mail`,
        changes: change,
      });

      let professional: UserView["professional"];
      if (professionalId) {
        const { data: prof } = await admin
          .from("professionals")
          .select("id, name, status")
          .eq("id", professionalId)
          .maybeSingle();
        if (prof) professional = { id: prof.id, name: prof.name, status: prof.status };
      }

      return {
        success: true,
        inviteSent: invite.sent,
        inviteError: invite.error,
        user: {
          id: inserted.id,
          organizationId: inserted.organization_id,
          name: inserted.name,
          email: inserted.email,
          profile,
          professionalId: professionalId ?? undefined,
          professional,
          status: inserted.status,
          pendingInvite: true,
          createdAt: inserted.created_at,
          updatedAt: inserted.updated_at,
        },
      };
    } catch (err) {
      logError("[usersBackend] Erro inesperado em replaceUserEmailAction:", err);
      return { success: false, error: "Não foi possível trocar o e-mail." };
    }
  });
}
