"use server";

import { likeExact } from "@/lib/supabase/like";
import {
  PROFESSIONAL_LINK_LOCKED,
  activeUserLinkedTo,
  isProfessionalUniqueViolation,
  professionalTakenMessage,
} from "./professionalLink";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { UpdateUser, UserProfile, UserView } from "@gestarahub/contracts";
import { guard, invalidUserPayload, statusChangeBlocked } from "./userActionsShared";
import { resendInvitationAction } from "./inviteActions";
import { logError, withErrorScope } from "@/lib/log";
import { userProfileLabel } from "@/lib/labels";
import { auditUserAction } from "./usersAudit";

/**
 * Usuarios do espaco no banco: listar, editar e inativar.
 */

/**
 * Lista todos os usuários de uma organização no Supabase com join de profissionais
 * e status de convites pendentes.
 */
export async function listUsersFromDb(
  organizationId: string,
): Promise<UserView[]> {
  return withErrorScope(async () => {
    if (await guard(organizationId)) return [];
    try {
      const admin = createSupabaseAdminClient();

      const [usersRes, professionalsRes, invitationsRes] = await Promise.all([
        admin
          .from("users")
          .select("*")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: true }),
        admin
          .from("professionals")
          .select("id, name, status")
          .eq("organization_id", organizationId),
        admin
          .from("organization_invitations")
          .select("user_id, status")
          .eq("organization_id", organizationId)
          .eq("status", "pending"),
      ]);

      if (usersRes.error) {
        logError("[usersBackend] Erro ao listar usuários:", usersRes.error);
        return [];
      }

      const professionalsMap = new Map(
        (professionalsRes.data ?? []).map((p) => [p.id, p]),
      );

      const pendingUserIds = new Set(
        (invitationsRes.data ?? []).map((inv) => inv.user_id).filter(Boolean),
      );

      return (usersRes.data ?? []).map((row) => {
        const prof = row.professional_id
          ? professionalsMap.get(row.professional_id)
          : undefined;

        const isPending =
          pendingUserIds.has(row.id) || !row.auth_user_id;

        return {
          id: row.id,
          organizationId: row.organization_id,
          name: row.name,
          email: row.email,
          profile: row.profile as UserProfile,
          professionalId: row.professional_id || undefined,
          professional: prof
            ? { id: prof.id, name: prof.name, status: prof.status }
            : undefined,
          status: row.status,
          pendingInvite: isPending && row.status === "active",
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      });
    } catch (err) {
      logError("[usersBackend] Erro inesperado em listUsersFromDb:", err);
      return [];
    }
  });
}

/**
 * Atualiza os dados de um usuário no Supabase.
 */
export async function updateUserInDb(
  organizationId: string,
  userId: string,
  payload: UpdateUser,
): Promise<{ success: boolean; error?: string; field?: "email" | "professionalId" }> {
  return withErrorScope(async () => {
    const denied = await guard(organizationId, {
      manage: true,
      targetUserId: userId,
      targetProfile: payload.profile !== undefined || payload.status !== undefined || payload.professionalId !== undefined
        ? (payload.profile ?? undefined)
        : undefined,
    });
    if (denied) return { success: false, error: denied };
    // Mudar perfil, status ou vinculo de alguem pede `users:manage`, mesmo de si.
    if (
      (payload.status !== undefined || payload.professionalId !== undefined || payload.profile !== undefined) &&
      (await guard(organizationId, { manage: true, targetUserId: userId, targetProfile: payload.profile ?? "attendant" }))
    ) {
      return { success: false, error: "Você não tem permissão para esta ação." };
    }
    const invalid = await invalidUserPayload(organizationId, payload, { partial: true });
    if (invalid) return { success: false, ...invalid };
    if (payload.status !== undefined && !["active", "inactive"].includes(payload.status as string)) {
      return { success: false, error: "Situação inválida." };
    }
    try {
      const admin = createSupabaseAdminClient();

      // 1. Confere estado atual do usuário (se tem auth_user_id, a conta já está confirmada/ativa)
      const { data: currentUser } = await admin
        .from("users")
        .select("name, email, auth_user_id, professional_id, status, profile")
        .eq("id", userId)
        .eq("organization_id", organizationId)
        .maybeSingle();

      if (!currentUser) {
        return { success: false, error: "Usuário não encontrado." };
      }
      const blocked = await statusChangeBlocked(
        organizationId,
        { id: userId, profile: currentUser.profile as UserProfile, status: String(currentUser.status) },
        { profile: payload.profile, status: payload.status },
      );
      if (blocked) return { success: false, error: blocked };

      // Vinculo com o instrutor (professionalLink.ts): travado depois do aceite e
      // no maximo um usuario ativo por instrutor, inclusive ao reativar.
      const currentProfessional = (currentUser.professional_id as string | null) ?? null;
      const nextProfessional =
        payload.professionalId !== undefined ? payload.professionalId || null : currentProfessional;
      if (currentUser.auth_user_id && currentProfessional && nextProfessional !== currentProfessional) {
        return { success: false, error: PROFESSIONAL_LINK_LOCKED, field: "professionalId" };
      }
      const nextStatus = payload.status ?? (currentUser.status as string);
      const reactivating = payload.status === "active" && currentUser.status !== "active";
      if (nextStatus === "active" && nextProfessional) {
        const clash = await activeUserLinkedTo(admin, organizationId, nextProfessional, userId);
        if (clash) return { success: false, error: professionalTakenMessage(clash, reactivating), field: "professionalId" };
      }

      const nextEmail = payload.email !== undefined ? payload.email.trim().toLowerCase() : undefined;
      const emailChanged = Boolean(nextEmail && nextEmail !== (currentUser.email as string).toLowerCase());

      if (emailChanged) {
        // Bloqueia alteração de e-mail quando a conta já foi ativada (padrão SaaS de segurança)
        if (currentUser.auth_user_id) {
          return {
            success: false,
            error: "O e-mail de acesso não pode ser alterado após a ativação da conta.",
          };
        }

        // Se ainda pendente de ativação, valida duplicidade na mesma organização
        const { data: duplicate } = await admin
          .from("users")
          .select("id")
          .eq("organization_id", organizationId)
          .ilike("email", likeExact(nextEmail!))
          .neq("id", userId)
          .maybeSingle();

        if (duplicate) {
          return { success: false, error: "Já existe um usuário com este e-mail." };
        }
      }

      const updatePayload: Record<string, unknown> = {};

      if (payload.name !== undefined) updatePayload.name = payload.name.trim();
      if (payload.email !== undefined) updatePayload.email = payload.email.trim().toLowerCase();
      if (payload.profile !== undefined) updatePayload.profile = payload.profile;
      if (payload.professionalId !== undefined) {
        updatePayload.professional_id = payload.professionalId || null;
      }
      if (payload.status !== undefined) updatePayload.status = payload.status;

      const { error } = await admin
        .from("users")
        .update(updatePayload)
        .eq("id", userId)
        .eq("organization_id", organizationId);

      if (isProfessionalUniqueViolation(error)) {
        return { success: false, error: "Este profissional acabou de ser ligado a outro usuário. Atualize a tela e confira.", field: "professionalId" };
      }
      if (error) {
        logError("[usersBackend] Erro ao atualizar usuário:", error);
        return { success: false, error: "Erro ao atualizar usuário no banco." };
      }

      // Auditoria no servidor (07/12/2026): perfil, situacao, vinculo e e-mail.
      const beforeProfile = currentUser.profile as UserProfile;
      const afterProfile = payload.profile ?? beforeProfile;
      const afterName = payload.name?.trim() || String(currentUser.name ?? "");
      const changes = [];
      if (afterProfile !== beforeProfile) {
        changes.push({ field: "profile", label: "Perfil", before: userProfileLabel(beforeProfile), after: userProfileLabel(afterProfile) });
      }
      if (emailChanged) {
        changes.push({ field: "email", label: "E-mail do convite", before: String(currentUser.email), after: nextEmail! });
      }
      if (payload.professionalId !== undefined && nextProfessional !== currentProfessional) {
        changes.push({ field: "professionalId", label: "Vínculo com o instrutor", before: currentProfessional ? "Ligado" : "Sem vínculo", after: nextProfessional ? "Ligado" : "Sem vínculo" });
      }
      const reactivated = currentUser.status !== "active" && nextStatus === "active";
      const inactivated = currentUser.status === "active" && nextStatus === "inactive";
      // Inativar pela edicao tambem cancela o convite em aberto (revisao de
      // seguranca de 21/12/2026): antes so o "Inativar" do menu cancelava, e o
      // link antigo ainda ativava o acesso.
      if (nextStatus === "inactive") {
        await admin
          .from("organization_invitations")
          .update({ status: "revoked" })
          .eq("organization_id", organizationId)
          .eq("user_id", userId)
          .eq("status", "pending");
      }
      await auditUserAction({
        action: reactivated ? "activated" : inactivated ? "inactivated" : "updated",
        user: { id: userId, name: afterName, profile: afterProfile },
        predicate: `${reactivated ? "reativou" : inactivated ? "inativou" : "atualizou"} o usuário ${afterName}`,
        changes,
      });

      // Se o e-mail mudou enquanto o convite estava pendente, envia convite para o novo endereço
      if (emailChanged) {
        await resendInvitationAction(organizationId, userId);
      }

      return { success: true };
    } catch (err) {
      logError("[usersBackend] Erro inesperado em updateUserInDb:", err);
      return { success: false, error: "Falha na comunicação com o banco." };
    }
  });
}

/**
 * Inativa um usuário e revoga convites pendentes.
 */
export async function inactivateUserInDb(
  organizationId: string,
  userId: string,
): Promise<{ success: boolean; error?: string }> {
  return withErrorScope(async () => {
    const denied = await guard(organizationId, { manage: true, targetUserId: userId, targetProfile: "attendant" });
    if (denied) return { success: false, error: denied };
    try {
      const admin = createSupabaseAdminClient();
      const { data: target } = await admin
        .from("users")
        .select("name, profile, status")
        .eq("id", userId)
        .eq("organization_id", organizationId)
        .maybeSingle();
      if (!target) return { success: false, error: "Usuário não encontrado." };
      const blocked = await statusChangeBlocked(
        organizationId,
        { id: userId, profile: target.profile as UserProfile, status: String(target.status) },
        { status: "inactive" },
      );
      if (blocked) return { success: false, error: blocked };

      await admin
        .from("organization_invitations")
        .update({ status: "revoked" })
        .eq("organization_id", organizationId)
        .eq("user_id", userId)
        .eq("status", "pending");

      const { error } = await admin
        .from("users")
        .update({ status: "inactive" })
        .eq("id", userId)
        .eq("organization_id", organizationId);

      if (error) {
        logError("[usersBackend] Erro ao inativar usuário:", error);
        return { success: false, error: "Não foi possível inativar o usuário." };
      }

      const name = String(target?.name ?? "Usuário");
      await auditUserAction({
        action: "inactivated",
        user: { id: userId, name, profile: (target?.profile as UserProfile) ?? "attendant" },
        predicate: `inativou o usuário ${name}`,
      });
      return { success: true };
    } catch (err) {
      logError("[usersBackend] Erro inesperado em inactivateUserInDb:", err);
      return { success: false, error: "Falha ao inativar usuário." };
    }
  });
}
