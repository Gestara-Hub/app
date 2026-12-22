-- =============================================================================
-- Migration: 20261219000132_session_changes.sql
-- Description: "Aula alterada" (doc product/32, etapa 2). Uma aula pode mudar
--   de horario e/ou de quem da a aula so naquela data: linha kind 'changed',
--   scope 'session', com o horario original em session_start (o id da aula
--   nao muda), o novo em changed_start/changed_end e a pessoa em instructor_id.
--   A alteracao nao decide se a aula acontece: a aula pode ter uma linha de
--   situacao (cancelada ou mantida) e uma de alteracao, por isso o indice unico
--   da aula passa a separar as duas.
--   O substituto de hoje (class_session_overrides) vira alteracao: as linhas
--   sao copiadas para ca e o app deixa de ler a tabela antiga, que fica parada
--   (sem apagar nada) ate uma limpeza futura.
-- =============================================================================

ALTER TABLE public.schedule_exceptions
  ADD COLUMN IF NOT EXISTS changed_start text
    CHECK (changed_start IS NULL OR changed_start ~ '^[0-2][0-9]:[0-5][0-9]$'),
  ADD COLUMN IF NOT EXISTS changed_end text
    CHECK (changed_end IS NULL OR changed_end ~ '^[0-2][0-9]:[0-5][0-9]$');

ALTER TABLE public.schedule_exceptions
  ADD CONSTRAINT schedule_exceptions_changed_session CHECK (kind <> 'changed' OR scope = 'session');

DROP INDEX IF EXISTS public.idx_schedule_exceptions_one_per_session;
-- Uma linha de situacao por aula (cancelar de novo ou reativar troca a linha).
CREATE UNIQUE INDEX IF NOT EXISTS idx_schedule_exceptions_one_status_per_session
  ON public.schedule_exceptions(organization_id, class_group_id, start_date, session_start)
  WHERE scope = 'session' AND kind <> 'changed';
-- E uma de alteracao.
CREATE UNIQUE INDEX IF NOT EXISTS idx_schedule_exceptions_one_change_per_session
  ON public.schedule_exceptions(organization_id, class_group_id, start_date, session_start)
  WHERE kind = 'changed';

-- Substitutos de hoje viram alteracao so da pessoa (id da aula: turma~data~inicio).
INSERT INTO public.schedule_exceptions (
  organization_id, unit_id, kind, scope, class_group_id, instructor_id, session_start,
  start_date, end_date, reason, created_at, updated_at
)
SELECT
  o.organization_id,
  g.unit_id,
  'changed',
  'session',
  g.id,
  o.instructor_id,
  split_part(o.session_id, '~', 3),
  split_part(o.session_id, '~', 2)::date,
  split_part(o.session_id, '~', 2)::date,
  NULLIF(btrim(o.reason), ''),
  o.created_at,
  o.updated_at
FROM public.class_session_overrides o
JOIN public.class_groups g
  ON g.id = split_part(o.session_id, '~', 1) AND g.organization_id = o.organization_id
JOIN public.professionals p
  ON p.id = o.instructor_id
WHERE o.instructor_id IS NOT NULL
  AND split_part(o.session_id, '~', 2) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  AND split_part(o.session_id, '~', 3) ~ '^[0-2][0-9]:[0-5][0-9]$'
ON CONFLICT DO NOTHING;
