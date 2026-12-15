-- =============================================================================
-- Migration: 20261214000124_space_purge.sql
-- Description: "Excluir de vez" (Zona de perigo etapa 4, 14/12/2026, doc
--   product/24 §8.3 e §7.2). Depois dos 30 dias da exclusao agendada, a equipe
--   do GestaraHub conclui no painel. Esta funcao faz a parte do banco numa
--   transacao so:
--     - apaga a operacao (turmas, matriculas, chamada, eventos, notas, medidas,
--       documentos, anexos, modelos e historico de mensagens, convites,
--       WhatsApp, regras de repasse, recorrencias, erros);
--     - anonimiza e guarda o que a lei manda guardar por 5 anos: cobrancas,
--       pagamentos online, lancamentos, repasses pagos, aceites dos termos,
--       historico do plano e Auditoria. Alunos, responsaveis, usuarios,
--       professores e unidades ficam sem nome, contato, documento e endereco;
--     - marca o espaco 'deleted' (nao volta).
--   O painel apaga depois os arquivos do Storage (prefixo "<espaco>/") e os
--   logins sem outro espaco (Auth), que o banco nao alcanca.
-- =============================================================================

ALTER TABLE public.organizations DROP CONSTRAINT IF EXISTS organizations_status_check;
ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_status_check CHECK (status IN ('active', 'inactive', 'deletion_scheduled', 'deleted'));

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
COMMENT ON COLUMN public.organizations.deleted_at IS 'Quando a equipe excluiu o espaco de vez (dados anonimizados).';

CREATE OR REPLACE FUNCTION platform.purge_space(
  p_org text, p_reason text, p_admin uuid, p_admin_name text, p_ip text, p_ua text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, platform AS $$
DECLARE
  v_org public.organizations%ROWTYPE;
  v_label text := 'Suporte do GestaraHub';
  v_counts jsonb := '{}'::jsonb;
  v_table text;
  v_n int;
  -- Apagadas, nesta ordem (as RESTRICT antes de quem elas apontam).
  v_delete text[] := ARRAY[
    'event_attendances', 'event_registrations', 'event_sessions', 'events',
    'attendances', 'class_reservations', 'waitlist', 'issued_certificates', 'assessments',
    'student_measurements', 'person_documents', 'schedule_exceptions', 'class_session_overrides',
    'enrollments', 'class_groups', 'student_packages', 'lesson_packages', 'plans', 'categories',
    'message_logs', 'message_templates', 'attachments', 'organization_invitations',
    'teacher_pay_rules', 'roles', 'financial_recurrences', 'whatsapp_connections',
    'whatsapp_credentials', 'webhook_events', 'error_logs'
  ];
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'Diga o motivo.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_org FROM public.organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Espaço não encontrado.' USING ERRCODE = 'P0002'; END IF;
  IF v_org.status <> 'deletion_scheduled' THEN
    RAISE EXCEPTION 'Só um espaço com a exclusão agendada pelo dono pode ser excluído de vez.' USING ERRCODE = '22023';
  END IF;
  IF v_org.deletion_purge_after IS NULL OR v_org.deletion_purge_after > now() THEN
    RAISE EXCEPTION 'Os 30 dias para o dono desfazer ainda não passaram.' USING ERRCODE = '22023';
  END IF;

  -- Segredos do WhatsApp no Vault: saem junto (sem eles a linha nao serve).
  BEGIN
    DELETE FROM vault.secrets s
     USING public.whatsapp_credentials c
     WHERE c.organization_id = p_org AND s.id IN (c.token_secret_id::uuid, c.pin_secret_id::uuid);
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Vault: %', SQLERRM;
  END;

  FOREACH v_table IN ARRAY v_delete LOOP
    CONTINUE WHEN NOT EXISTS (
      SELECT 1 FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND c.table_name = v_table AND c.column_name = 'organization_id');
    EXECUTE format('DELETE FROM public.%I WHERE organization_id = $1', v_table) USING p_org;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object(v_table, v_n);
  END LOOP;

  -- Guardados sem identificar ninguem.
  UPDATE public.clients
     SET name = 'Aluno excluído', phone = NULL, email = NULL, birth_date = NULL, guardians = NULL,
         notes = NULL, address = NULL, cpf = NULL, gateway_customer_id = NULL,
         minor_consent_by = NULL, minor_consent_evidence = NULL, whatsapp_consent_by = NULL,
         progressions = CASE jsonb_typeof(progressions) WHEN 'array' THEN '[]'::jsonb ELSE '{}'::jsonb END,
         status = 'inactive'
   WHERE organization_id = p_org;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('clients_anonymized', v_n);

  UPDATE public.professionals
     SET name = 'Professor excluído', phone = NULL, address = NULL, email = NULL, status = 'inactive'
   WHERE organization_id = p_org;
  UPDATE public.units SET name = 'Unidade', address = NULL, phone = NULL WHERE organization_id = p_org;
  -- Usuarios: o login (auth_user_id) fica ate o painel decidir se exclui; o nome e o e-mail saem.
  UPDATE public.users
     SET name = 'Usuário excluído', email = 'excluido-' || id || '@gestarahub.invalid', status = 'inactive', professional_id = NULL
   WHERE organization_id = p_org;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_counts := v_counts || jsonb_build_object('users_anonymized', v_n);
  UPDATE public.online_payments
     SET pix_copy_paste = NULL, pix_qr_code_base64 = NULL, link_url = NULL, public_code = NULL
   WHERE organization_id = p_org;

  UPDATE public.organizations
     SET name = 'Espaço excluído', status = 'deleted', deleted_at = now(),
         settings = jsonb_build_object('deleted', true), gateway_api_key = NULL, gateway_webhook_url = NULL
   WHERE id = p_org;

  -- Cache do mundo do espaco: os gatilhos acima o recriam, entao sai por ultimo.
  DELETE FROM public.world_buckets WHERE organization_id = p_org;
  DELETE FROM public.world_versions WHERE organization_id = p_org;

  INSERT INTO public.audit_logs (id, organization_id, actor, action, target, summary, changes, security, source)
  VALUES (gen_random_uuid(), p_org,
          jsonb_build_object('kind', 'system', 'userId', 'platform', 'name', v_label, 'profile', 'owner'),
          'deleted', jsonb_build_object('type', 'settings', 'id', p_org, 'label', 'Exclusão do espaço'),
          v_label || ' excluiu o espaço de vez, a pedido do dono', NULL, true, 'platform');
  -- O nome do espaco fica so no registro do painel (contrato com o GestaraHub).
  INSERT INTO platform.audit_logs (admin_id, admin_name, action, organization_id, target, reason, before, after, ip, user_agent)
  VALUES (p_admin, p_admin_name, 'space.purge', p_org, '{}'::jsonb, p_reason,
          jsonb_build_object('status', v_org.status, 'name', v_org.name,
                             'requestedAt', v_org.deletion_requested_at, 'requestedBy', v_org.deletion_requested_by),
          jsonb_build_object('status', 'deleted', 'counts', v_counts), p_ip, p_ua);
  RETURN v_counts;
END $$;

-- Logins do espaco excluido que nao entram em nenhum outro espaco ativo: o
-- painel apaga no Auth (a linha do usuario fica, com auth_user_id nulo).
CREATE OR REPLACE FUNCTION platform.purged_space_logins(p_org text)
RETURNS TABLE (auth_user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, platform AS $$
  SELECT u.auth_user_id
    FROM public.users u
    JOIN public.organizations o ON o.id = u.organization_id AND o.status = 'deleted'
   WHERE u.organization_id = p_org
     AND u.auth_user_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.users other
        JOIN public.organizations oo ON oo.id = other.organization_id AND oo.status IN ('active', 'deletion_scheduled')
        WHERE other.auth_user_id = u.auth_user_id AND other.organization_id <> p_org AND other.status = 'active')
     AND NOT EXISTS (SELECT 1 FROM platform.admins a WHERE a.auth_user_id = u.auth_user_id);
$$;

-- Login que segue em outro espaco: so desliga deste (a linha anonimizada perde o vinculo).
CREATE OR REPLACE FUNCTION platform.detach_purged_space_logins(p_org text)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, platform AS $$
DECLARE v_n int;
BEGIN
  UPDATE public.users u SET auth_user_id = NULL
   WHERE u.organization_id = p_org
     AND u.auth_user_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = p_org AND o.status = 'deleted')
     AND u.auth_user_id NOT IN (SELECT l.auth_user_id FROM platform.purged_space_logins(p_org) l);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- Reativar pelo painel: nunca um espaco excluido de vez.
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
         deletion_requested_by = NULL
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

REVOKE ALL ON FUNCTION platform.purge_space(text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION platform.purged_space_logins(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION platform.detach_purged_space_logins(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION platform.set_space_status(text, text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION platform.purge_space(text, text, uuid, text, text, text) TO platform_app;
GRANT EXECUTE ON FUNCTION platform.purged_space_logins(text) TO platform_app;
GRANT EXECUTE ON FUNCTION platform.detach_purged_space_logins(text) TO platform_app;
GRANT EXECUTE ON FUNCTION platform.set_space_status(text, text, text, uuid, text, text, text) TO platform_app;
