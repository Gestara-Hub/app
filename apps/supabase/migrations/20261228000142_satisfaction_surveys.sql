-- =============================================================================
-- Migration: 20261228000142_satisfaction_surveys.sql
-- Description: pesquisa de satisfacao (doc product/37, Pro). Cada linha e o
--   convite de um aluno numa rodada e, depois, a resposta dele: nota de 0 a 10
--   e um comentario opcional. O codigo e aleatorio, nao leva dado pessoal e abre
--   a pagina publica /p/s/<codigo>, que vale 14 dias e so grava a resposta desta
--   linha. Gravado pelo servidor (apply_world_changes, lista v_allowed abaixo);
--   so proprietario e gerente leem direto pelo banco.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.satisfaction_surveys (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  round_id text NOT NULL,
  student_id text NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  code text NOT NULL CHECK (code ~ '^[a-z0-9]{16,40}$'),
  -- Quem recebe: o aluno ou o responsavel (aluno menor).
  recipient text NOT NULL DEFAULT 'student' CHECK (recipient IN ('student', 'guardian')),
  sent_by text,
  expires_at timestamptz NOT NULL,
  answered_at timestamptz,
  score smallint CHECK (score IS NULL OR score BETWEEN 0 AND 10),
  comment text CHECK (comment IS NULL OR length(comment) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT satisfaction_surveys_answer CHECK ((answered_at IS NULL) = (score IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_satisfaction_surveys_code ON public.satisfaction_surveys(code);
CREATE INDEX IF NOT EXISTS idx_satisfaction_surveys_org_pk ON public.satisfaction_surveys(organization_id, id);
CREATE INDEX IF NOT EXISTS idx_satisfaction_surveys_student ON public.satisfaction_surveys(organization_id, student_id);
CREATE INDEX IF NOT EXISTS idx_satisfaction_surveys_round ON public.satisfaction_surveys(organization_id, round_id);

CREATE TRIGGER trg_satisfaction_surveys_updated_at
  BEFORE UPDATE ON public.satisfaction_surveys
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.satisfaction_surveys ENABLE ROW LEVEL SECURITY;
CREATE POLICY satisfaction_surveys_select_own ON public.satisfaction_surveys FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.current_organization_id())
    AND (SELECT public.current_user_profile()) IN ('owner', 'manager')
  );
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.satisfaction_surveys FROM anon, authenticated;
-- Mesma barreira das outras tabelas: sem o segundo fator, nada (migracao 70).
CREATE POLICY require_second_factor ON public.satisfaction_surveys AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.second_factor_ok())) WITH CHECK ((SELECT public.second_factor_ok()));

-- A gravacao do mundo passa a aceitar a tabela (mesma funcao da migracao 117).
CREATE OR REPLACE FUNCTION public.apply_world_changes(
  p_organization_id text,
  p_changes jsonb,
  p_expected_version bigint,
  p_read_buckets integer[] DEFAULT NULL,
  p_write_buckets integer[] DEFAULT NULL
)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_allowed constant text[] := ARRAY[
    'organizations', 'units', 'users', 'roles', 'categories', 'professionals', 'clients', 'plans',
    'lesson_packages', 'student_packages', 'charges', 'class_groups', 'enrollments', 'attendances',
    'waitlist', 'class_reservations', 'class_session_overrides', 'schedule_exceptions', 'assessments', 'student_measurements', 'issued_certificates', 'person_documents',
    'events', 'event_sessions', 'event_registrations', 'event_attendances',
    'financial_categories',
    'financial_recurrences', 'financial_entries', 'teacher_pay_rules', 'teacher_payouts', 'online_payments',
    'whatsapp_connections', 'message_templates', 'message_logs', 'satisfaction_surveys', 'audit_logs'
  ];
  v_group record;
  v_version bigint;
  v_direct bigint;
BEGIN
  IF p_organization_id IS NULL THEN
    RAISE EXCEPTION 'world: espaço ausente' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.world_versions (organization_id) VALUES (p_organization_id) ON CONFLICT DO NOTHING;
  IF p_read_buckets IS NULL THEN
    -- Espaco inteiro lido: qualquer gravacao depois da leitura conflita.
    UPDATE public.world_versions
      SET version = version + 1, updated_at = now()
      WHERE organization_id = p_organization_id AND version = p_expected_version
      RETURNING version INTO v_version;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'world: o espaço mudou depois da leitura' USING ERRCODE = 'PT409';
    END IF;
  ELSE
    -- Recorte lido: so conflita gravacao que marcou um balde lido depois da
    -- leitura, ou gravacao direta (fora do motor, sem baldes). O UPDATE trava a
    -- linha do espaco: as gravacoes seguem uma por vez, mas so as que mexem no
    -- que esta leu a fazem tentar de novo.
    UPDATE public.world_versions
      SET version = version + 1, updated_at = now()
      WHERE organization_id = p_organization_id
      RETURNING version, direct_version INTO v_version, v_direct;
    IF v_direct > p_expected_version OR EXISTS (
      SELECT 1 FROM public.world_buckets b
      WHERE b.organization_id = p_organization_id
        AND b.bucket = ANY (p_read_buckets)
        AND b.version > p_expected_version
    ) THEN
      RAISE EXCEPTION 'world: o que esta ação leu mudou depois da leitura' USING ERRCODE = 'PT409';
    END IF;
  END IF;

  -- Marca os baldes do que esta gravacao muda (quem leu isso conflita).
  IF p_write_buckets IS NOT NULL THEN
    INSERT INTO public.world_buckets (organization_id, bucket, version)
      SELECT p_organization_id, b, v_version FROM unnest(p_write_buckets) AS b
      ON CONFLICT (organization_id, bucket) DO UPDATE SET version = excluded.version;
  END IF;

  -- Cada lista vira grupos seguidos da mesma tabela (e, nas gravacoes, do
  -- mesmo tipo), na ordem do app: um comando por grupo em vez de tres
  -- consultas por linha (doc 19, secao 11). Os grupos saem de uma consulta so
  -- (juntar linha a linha num laco copiaria o lote a cada linha).
  FOR v_group IN
    WITH items AS (
      SELECT e, n, e->>'table' AS tbl, e->>'pk' AS pk
        FROM jsonb_array_elements(coalesce(p_changes->'deletes', '[]'::jsonb)) WITH ORDINALITY AS x(e, n)
    ), marked AS (
      SELECT *, CASE WHEN tbl IS DISTINCT FROM lag(tbl) OVER (ORDER BY n) THEN 1 ELSE 0 END AS starts FROM items
    ), numbered AS (
      SELECT *, sum(starts) OVER (ORDER BY n) AS grp FROM marked
    )
    SELECT grp, min(tbl) AS tbl, min(pk) AS pk, jsonb_agg(e->>'key' ORDER BY n) AS items
      FROM numbered GROUP BY grp ORDER BY grp
  LOOP
    IF NOT v_group.tbl = ANY (v_allowed) OR v_group.tbl IN ('organizations', 'units', 'audit_logs') THEN
      RAISE EXCEPTION 'world: exclusão não permitida em %', v_group.tbl USING ERRCODE = '42501';
    END IF;
    PERFORM public.world_delete_batch(p_organization_id, v_group.tbl, v_group.pk, v_group.items);
  END LOOP;

  FOR v_group IN
    WITH items AS (
      SELECT e, n, e->>'table' AS tbl, e->>'pk' AS pk, coalesce(e->>'op', 'upsert') AS op
        FROM jsonb_array_elements(coalesce(p_changes->'upserts', '[]'::jsonb)) WITH ORDINALITY AS x(e, n)
    ), marked AS (
      SELECT *, CASE WHEN (tbl, op) IS DISTINCT FROM (lag(tbl) OVER (ORDER BY n), lag(op) OVER (ORDER BY n)) THEN 1 ELSE 0 END AS starts
        FROM items
    ), numbered AS (
      SELECT *, sum(starts) OVER (ORDER BY n) AS grp FROM marked
    )
    SELECT grp, min(tbl) AS tbl, min(pk) AS pk, jsonb_agg(e ORDER BY n) AS items
      FROM numbered GROUP BY grp ORDER BY grp
  LOOP
    IF NOT v_group.tbl = ANY (v_allowed) THEN
      RAISE EXCEPTION 'world: tabela fora do mundo: %', v_group.tbl USING ERRCODE = '42501';
    END IF;
    PERFORM public.world_upsert_batch(p_organization_id, v_group.tbl, v_group.pk, v_group.items);
  END LOOP;
END;
$function$;

-- Espaco excluido de vez: as respostas saem junto (o comentario e texto livre).
CREATE OR REPLACE FUNCTION public.drop_satisfaction_surveys_of_deleted_space()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.satisfaction_surveys WHERE organization_id = NEW.id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.drop_satisfaction_surveys_of_deleted_space() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS organizations_drop_satisfaction_surveys ON public.organizations;
CREATE TRIGGER organizations_drop_satisfaction_surveys
  AFTER UPDATE OF status ON public.organizations
  FOR EACH ROW WHEN (NEW.status = 'deleted' AND OLD.status IS DISTINCT FROM 'deleted')
  EXECUTE FUNCTION public.drop_satisfaction_surveys_of_deleted_space();
