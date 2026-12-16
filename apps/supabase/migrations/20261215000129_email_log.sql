-- Registro dos e-mails enviados (15/12/2026, doc technical/34).
-- Uma linha por tentativa de envio do app e do painel: o que foi, para quem e
-- se o Amazon SES aceitou. Nunca o texto, link ou codigo. Guarda 180 dias.

CREATE TABLE IF NOT EXISTS public.email_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Vazio: envio sem espaco (link de cadastro, nova senha, convite do painel).
  organization_id text REFERENCES public.organizations(id) ON DELETE SET NULL,
  -- Tipo do e-mail (lista em @gestarahub/core/email-log).
  kind text NOT NULL CHECK (length(kind) BETWEEN 1 AND 60),
  -- Aluno e publico (ingresso de evento): so mascarado ("an***@gmail.com").
  to_email text NOT NULL CHECK (length(to_email) BETWEEN 1 AND 320),
  subject text NOT NULL,
  -- "sent" = o SES aceitou. Entregue, devolvido e spam ficam para a etapa 2.
  status text NOT NULL CHECK (status IN ('sent', 'failed')),
  error text,
  -- Id do envio no SES: liga a linha aos avisos de entrega e devolucao.
  ses_message_id text,
  source text NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'admin'))
);

-- Tela geral do painel e limpeza: mais recente primeiro.
CREATE INDEX IF NOT EXISTS idx_email_log_created ON public.email_log (created_at DESC, id);
-- Aba "E-mails" do espaco.
CREATE INDEX IF NOT EXISTS idx_email_log_org_created
  ON public.email_log (organization_id, created_at DESC)
  WHERE organization_id IS NOT NULL;
-- "O que esta pessoa recebeu antes de ter espaco?"
CREATE INDEX IF NOT EXISTS idx_email_log_to_without_org
  ON public.email_log (lower(to_email))
  WHERE organization_id IS NULL;

-- So o servidor do app grava; o painel le por politica e grava pela funcao abaixo.
ALTER TABLE public.email_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_log FROM anon, authenticated;
GRANT SELECT ON public.email_log TO platform_app;
CREATE POLICY email_log_platform_app_select ON public.email_log FOR SELECT TO platform_app USING (true);

CREATE OR REPLACE FUNCTION platform.record_email(
  p_org text, p_kind text, p_to text, p_subject text, p_status text, p_error text, p_message_id text
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.email_log (organization_id, kind, to_email, subject, status, error, ses_message_id, source)
  VALUES (p_org, p_kind, p_to, p_subject, p_status, p_error, p_message_id, 'admin');
$$;
REVOKE ALL ON FUNCTION platform.record_email(text, text, text, text, text, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION platform.record_email(text, text, text, text, text, text, text) TO platform_app;

-- E-mails de um espaco: os dele e os sem espaco mandados a quem e usuario dele
-- (o link de cadastro sai antes de o espaco existir). O painel nao le public.users.
CREATE OR REPLACE FUNCTION platform.space_email_ids(p_org text)
RETURNS TABLE (id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.id FROM public.email_log l WHERE l.organization_id = p_org
  UNION ALL
  SELECT l.id FROM public.email_log l
   WHERE l.organization_id IS NULL
     AND lower(l.to_email) IN (SELECT lower(u.email) FROM public.users u WHERE u.organization_id = p_org);
$$;
REVOKE ALL ON FUNCTION platform.space_email_ids(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION platform.space_email_ids(text) TO platform_app;

-- Todo dia as 03:50 de Brasilia (06:50 UTC). Reagenda se ja existir.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'email-log-prune-daily';
SELECT cron.schedule('email-log-prune-daily', '50 6 * * *',
  $$DELETE FROM public.email_log WHERE created_at < now() - interval '180 days'$$);

-- "Excluir de vez" (migracao 124) apaga tambem os envios do espaco. O resto da funcao e igual.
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
    'whatsapp_credentials', 'webhook_events', 'error_logs', 'email_log'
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

  -- Envios sem espaco (link de cadastro, nova senha, codigo) de quem so esta neste espaco.
  -- Antes de anonimizar os usuarios: depois o e-mail ja nao existe.
  DELETE FROM public.email_log l
   WHERE l.organization_id IS NULL
     AND lower(l.to_email) IN (SELECT lower(u.email) FROM public.users u WHERE u.organization_id = p_org)
     AND NOT EXISTS (
       SELECT 1 FROM public.users other
        WHERE lower(other.email) = lower(l.to_email) AND other.organization_id <> p_org);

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
