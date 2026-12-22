-- =============================================================================
-- Migration: 20261222000137_space_abuse_block.sql
-- Description: Bloquear e excluir um espaco por abuso pelo painel (22/12/2026,
--   depois das contas de e-mail temporario de 21/12/2026; doc technical/26).
--   1. platform.block_space_for_abuse: inativa o espaco com o motivo, marca o
--      abuso e tira todos da equipe dos aparelhos (sessoes, aparelhos lembrados
--      e provas do segundo fator). O e-mail de quem estava nele nao cria espaco
--      novo (o app confere em public.email_blocked_for_abuse).
--   2. platform.schedule_abuse_purge: agenda a exclusao de vez para daqui a
--      7 dias (prazo para guardar a prova); o espaco segue bloqueado.
--   3. platform.purge_abusive_space: depois dos 7 dias, passa o espaco para a
--      exclusao agendada vencida e chama o mesmo platform.purge_space do dono.
--   4. platform.set_space_status: reativar tira a marca de abuso.
-- =============================================================================

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS abuse_blocked_at timestamptz,
  ADD COLUMN IF NOT EXISTS abuse_purge_after timestamptz;

COMMENT ON COLUMN public.organizations.abuse_blocked_at IS 'Quando a equipe do GestaraHub bloqueou o espaco por abuso.';
COMMENT ON COLUMN public.organizations.abuse_purge_after IS 'A partir de quando o espaco bloqueado por abuso pode ser excluido de vez.';

GRANT SELECT (abuse_blocked_at, abuse_purge_after) ON public.organizations TO platform_app;

-- 1. Bloquear por abuso.
CREATE OR REPLACE FUNCTION platform.block_space_for_abuse(
  p_org text, p_reason text, p_admin uuid, p_admin_name text, p_ip text, p_ua text
) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, platform, auth AS $$
DECLARE
  v_before text;
  v_blocked timestamptz;
  v_label text := 'Suporte do GestaraHub';
  v_logins uuid[];
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'Diga o motivo.' USING ERRCODE = '22023'; END IF;
  SELECT status, abuse_blocked_at INTO v_before, v_blocked FROM public.organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Espaço não encontrado.' USING ERRCODE = 'P0002'; END IF;
  IF v_before = 'deleted' THEN RAISE EXCEPTION 'Este espaço já foi excluído de vez.' USING ERRCODE = '22023'; END IF;
  IF v_blocked IS NOT NULL THEN RAISE EXCEPTION 'O espaço já está bloqueado por abuso.' USING ERRCODE = '22023'; END IF;

  UPDATE public.organizations
     SET status = 'inactive',
         abuse_blocked_at = now(),
         abuse_purge_after = NULL,
         deletion_requested_at = NULL,
         deletion_purge_after = NULL,
         deletion_requested_by = NULL
   WHERE id = p_org;

  -- Sai de todos os aparelhos: o app ja recusa espaco inativo, e assim ninguem
  -- segue com a sessao aberta nem com aparelho lembrado.
  SELECT coalesce(array_agg(DISTINCT u.auth_user_id), '{}') INTO v_logins
    FROM public.users u WHERE u.organization_id = p_org AND u.auth_user_id IS NOT NULL;
  DELETE FROM auth.sessions WHERE user_id = ANY (v_logins);
  DELETE FROM public.trusted_devices WHERE auth_user_id = ANY (v_logins);
  DELETE FROM public.two_factor_sessions WHERE auth_user_id = ANY (v_logins);
  UPDATE public.organization_invitations SET status = 'revoked' WHERE organization_id = p_org AND status = 'pending';

  INSERT INTO public.audit_logs (id, organization_id, actor, action, target, summary, changes, security, source)
  VALUES (gen_random_uuid(), p_org,
          jsonb_build_object('kind', 'system', 'userId', 'platform', 'name', v_label, 'profile', 'owner'),
          'updated', jsonb_build_object('type', 'space', 'id', p_org, 'label', 'Situação do espaço'),
          v_label || ' bloqueou o espaço por uso indevido', NULL, true, 'platform');
  INSERT INTO platform.audit_logs (admin_id, admin_name, action, organization_id, target, reason, before, after, ip, user_agent)
  VALUES (p_admin, p_admin_name, 'space.block_abuse', p_org, '{}'::jsonb, p_reason,
          jsonb_build_object('status', v_before), jsonb_build_object('status', 'inactive', 'abuse', true, 'logins', cardinality(v_logins)),
          p_ip, p_ua);
  RETURN cardinality(v_logins);
END $$;

-- 2. Agendar a exclusao de vez (7 dias).
CREATE OR REPLACE FUNCTION platform.schedule_abuse_purge(
  p_org text, p_reason text, p_admin uuid, p_admin_name text, p_ip text, p_ua text
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, platform AS $$
DECLARE
  v_org public.organizations%ROWTYPE;
  v_after timestamptz := now() + interval '7 days';
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'Diga o motivo.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_org FROM public.organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Espaço não encontrado.' USING ERRCODE = 'P0002'; END IF;
  IF v_org.abuse_blocked_at IS NULL OR v_org.status <> 'inactive' THEN
    RAISE EXCEPTION 'Bloqueie o espaço por abuso antes de agendar a exclusão.' USING ERRCODE = '22023';
  END IF;
  IF v_org.abuse_purge_after IS NOT NULL THEN RAISE EXCEPTION 'A exclusão já está agendada.' USING ERRCODE = '22023'; END IF;
  UPDATE public.organizations SET abuse_purge_after = v_after WHERE id = p_org;
  INSERT INTO platform.audit_logs (admin_id, admin_name, action, organization_id, target, reason, before, after, ip, user_agent)
  VALUES (p_admin, p_admin_name, 'space.schedule_abuse_purge', p_org, '{}'::jsonb, p_reason,
          '{}'::jsonb, jsonb_build_object('purgeAfter', v_after), p_ip, p_ua);
  RETURN v_after;
END $$;

-- 3. Excluir de vez depois dos 7 dias: o mesmo caminho da exclusao pedida pelo dono.
CREATE OR REPLACE FUNCTION platform.purge_abusive_space(
  p_org text, p_reason text, p_admin uuid, p_admin_name text, p_ip text, p_ua text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, platform AS $$
DECLARE
  v_org public.organizations%ROWTYPE;
BEGIN
  SELECT * INTO v_org FROM public.organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Espaço não encontrado.' USING ERRCODE = 'P0002'; END IF;
  IF v_org.abuse_blocked_at IS NULL OR v_org.abuse_purge_after IS NULL THEN
    RAISE EXCEPTION 'Este espaço não tem exclusão por abuso agendada.' USING ERRCODE = '22023';
  END IF;
  IF v_org.abuse_purge_after > now() THEN
    RAISE EXCEPTION 'Os 7 dias para guardar a prova ainda não passaram.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.organizations
     SET status = 'deletion_scheduled',
         deletion_requested_at = coalesce(deletion_requested_at, abuse_blocked_at),
         deletion_purge_after = now(),
         deletion_requested_by = jsonb_build_object('kind', 'platform', 'name', p_admin_name)
   WHERE id = p_org;
  RETURN platform.purge_space(p_org, p_reason, p_admin, p_admin_name, p_ip, p_ua);
END $$;

-- 4. Reativar tira a marca de abuso (mesma funcao da migracao 124, mais as colunas novas).
CREATE OR REPLACE FUNCTION platform.set_space_status(
  p_org text, p_status text, p_reason text, p_admin uuid, p_admin_name text, p_ip text, p_ua text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, platform AS $$
DECLARE
  v_before text;
  v_label text := 'Suporte do GestaraHub';
BEGIN
  IF p_status NOT IN ('active', 'inactive') THEN RAISE EXCEPTION 'Situação inválida.' USING ERRCODE = '22023'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'Diga o motivo.' USING ERRCODE = '22023'; END IF;
  SELECT status INTO v_before FROM public.organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Espaço não encontrado.' USING ERRCODE = 'P0002'; END IF;
  IF v_before = 'deleted' THEN RAISE EXCEPTION 'Este espaço foi excluído de vez e não volta.' USING ERRCODE = '22023'; END IF;
  IF v_before = p_status THEN
    RAISE EXCEPTION '%', CASE p_status WHEN 'inactive' THEN 'O espaço já está inativo.' ELSE 'O espaço já está ativo.' END USING ERRCODE = '22023';
  END IF;
  UPDATE public.organizations
     SET status = p_status,
         deletion_requested_at = NULL,
         deletion_purge_after = NULL,
         deletion_requested_by = NULL,
         abuse_blocked_at = CASE WHEN p_status = 'active' THEN NULL ELSE abuse_blocked_at END,
         abuse_purge_after = CASE WHEN p_status = 'active' THEN NULL ELSE abuse_purge_after END
   WHERE id = p_org;
  INSERT INTO public.audit_logs (id, organization_id, actor, action, target, summary, changes, security, source)
  VALUES (gen_random_uuid(), p_org,
          jsonb_build_object('kind', 'system', 'userId', 'platform', 'name', v_label, 'profile', 'owner'),
          'updated', jsonb_build_object('type', 'space', 'id', p_org, 'label', 'Situação do espaço'),
          v_label || CASE
            WHEN p_status = 'inactive' THEN ' inativou o espaço'
            WHEN v_before = 'deletion_scheduled' THEN ' desfez a exclusão agendada do espaço'
            ELSE ' reativou o espaço' END, NULL, true, 'platform');
  INSERT INTO platform.audit_logs (admin_id, admin_name, action, organization_id, target, reason, before, after, ip, user_agent)
  VALUES (p_admin, p_admin_name, CASE p_status WHEN 'inactive' THEN 'space.inactivate' ELSE 'space.reactivate' END, p_org,
          '{}'::jsonb, p_reason, jsonb_build_object('status', v_before), jsonb_build_object('status', p_status), p_ip, p_ua);
END $$;

-- 5. O app confere no cadastro: e-mail de quem estava num espaco bloqueado por abuso.
CREATE OR REPLACE FUNCTION public.email_blocked_for_abuse(p_email text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u JOIN public.organizations o ON o.id = u.organization_id
     WHERE lower(u.email) = lower(trim(p_email)) AND o.abuse_blocked_at IS NOT NULL);
$$;

REVOKE ALL ON FUNCTION platform.block_space_for_abuse(text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION platform.schedule_abuse_purge(text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION platform.purge_abusive_space(text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION platform.set_space_status(text, text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.email_blocked_for_abuse(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION platform.block_space_for_abuse(text, text, uuid, text, text, text) TO platform_app;
GRANT EXECUTE ON FUNCTION platform.schedule_abuse_purge(text, text, uuid, text, text, text) TO platform_app;
GRANT EXECUTE ON FUNCTION platform.purge_abusive_space(text, text, uuid, text, text, text) TO platform_app;
GRANT EXECUTE ON FUNCTION platform.set_space_status(text, text, text, uuid, text, text, text) TO platform_app;
GRANT EXECUTE ON FUNCTION public.email_blocked_for_abuse(text) TO service_role;
