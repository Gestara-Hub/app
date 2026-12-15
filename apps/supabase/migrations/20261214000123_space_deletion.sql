-- =============================================================================
-- Migration: 20261214000123_space_deletion.sql
-- Description: Excluir o espaco com 30 dias para desfazer (Zona de perigo etapa
--   3, 14/12/2026, doc product/24 §8.3). O dono pede no app (servidor do app,
--   service_role): o espaco vai para 'deletion_scheduled'. Nessa situacao a
--   equipe nao entra, as rotinas diarias pulam o espaco (elas leem so 'active')
--   e as paginas publicas nao abrem. O dono entra e ve so "Desfazer exclusao" e
--   "Baixar dados". Depois de deletion_purge_after, a equipe do GestaraHub
--   conclui no painel (etapa 4, "Excluir de vez").
-- =============================================================================

ALTER TABLE public.organizations DROP CONSTRAINT IF EXISTS organizations_status_check;
ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_status_check CHECK (status IN ('active', 'inactive', 'deletion_scheduled'));

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS deletion_purge_after timestamptz,
  ADD COLUMN IF NOT EXISTS deletion_requested_by jsonb;

COMMENT ON COLUMN public.organizations.deletion_requested_at IS 'Quando o dono pediu a exclusao do espaco (Zona de perigo).';
COMMENT ON COLUMN public.organizations.deletion_purge_after IS 'A partir de quando a equipe pode excluir de vez (pedido + 30 dias).';
COMMENT ON COLUMN public.organizations.deletion_requested_by IS 'Quem pediu: {userId, name}.';

-- Exportacao dos dados pelo proprio dono ("Baixar dados", 14/12/2026): as
-- mesmas tabelas de platform.export_space, sem token, segredo, hash nem chave.
-- So o servidor do app chama (service_role), depois de conferir o dono.
CREATE OR REPLACE FUNCTION public.space_data_export(p_org text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tables text[] := ARRAY[
    'units', 'users', 'roles', 'professionals', 'clients', 'categories', 'class_groups', 'enrollments',
    'attendances', 'class_reservations', 'class_session_overrides', 'schedule_exceptions', 'waitlist', 'assessments',
    'student_measurements', 'person_documents', 'attachments',
    'events', 'event_sessions', 'event_registrations', 'event_attendances',
    'plans', 'lesson_packages', 'student_packages', 'charges', 'online_payments', 'financial_categories',
    'financial_entries', 'financial_recurrences', 'teacher_pay_rules', 'teacher_payouts', 'message_templates',
    'message_logs', 'legal_consents', 'subscription_events', 'audit_logs'
  ];
  v_table text;
  v_rows jsonb;
  v_result jsonb;
  v_org jsonb;
BEGIN
  SELECT to_jsonb(o) - 'gateway_api_key' - 'gateway_wallet_id' - 'gateway_account_id' INTO v_org FROM public.organizations o WHERE o.id = p_org;
  IF v_org IS NULL THEN RAISE EXCEPTION 'Espaço não encontrado.' USING ERRCODE = 'P0002'; END IF;
  v_result := jsonb_build_object('exportedAt', now(), 'organization', v_org);
  FOREACH v_table IN ARRAY v_tables LOOP
    CONTINUE WHEN NOT EXISTS (
      SELECT 1 FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND c.table_name = v_table AND c.column_name = 'organization_id');
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) FROM public.%I t WHERE t.organization_id = $1', v_table)
      INTO v_rows USING p_org;
    SELECT coalesce(jsonb_agg(
             (SELECT coalesce(jsonb_object_agg(k, v), '{}'::jsonb) FROM jsonb_each(row_) AS e(k, v)
               WHERE k !~* '(token|secret|hash|api_key|password|wallet|totp)')), '[]'::jsonb)
      INTO v_rows FROM jsonb_array_elements(v_rows) AS r(row_);
    v_result := v_result || jsonb_build_object(v_table, v_rows);
  END LOOP;
  RETURN v_result;
END $$;

REVOKE ALL ON FUNCTION public.space_data_export(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.space_data_export(text) TO service_role;

-- Reativar pelo painel um espaco com exclusao agendada desfaz a exclusao (o dono
-- pediu ao suporte): as datas do pedido saem junto. O resto como antes.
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

REVOKE ALL ON FUNCTION platform.set_space_status(text, text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION platform.set_space_status(text, text, text, uuid, text, text, text) TO platform_app;
