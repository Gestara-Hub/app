-- =============================================================================
-- Migration: 20261228000144_access_logs_and_audit_lock.sql
-- Description: guarda dos registros (28/12/2026, doc technical/21 "Registros de
--   acesso e auditoria protegida").
--   1. access_logs: data, hora e IP de quem usa o app, por 6 meses (Marco Civil,
--      art. 15; a Politica de Privacidade ja diz isso). Ate aqui so havia a
--      marca do IP em security_events, por 90 dias. Nem o servidor do app nem o
--      painel leem ou apagam: o app so acrescenta, pela funcao; a consulta
--      (ordem judicial) e de quem administra o banco.
--   2. security_events passa de 90 dias para 6 meses.
--   3. public.audit_logs so acrescenta, como platform.audit_logs (migracao 50).
--   Pode rodar mais de uma vez.
-- =============================================================================

-- 1. Registros de acesso -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.access_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- login | signup | use (uso do app: uma linha por pessoa, IP e hora)
  kind text NOT NULL CHECK (kind IN ('login', 'signup', 'use')),
  -- Sem chave estrangeira de proposito: apagar a pessoa ou o espaco nao mexe no registro.
  user_id text NOT NULL,
  organization_id text,
  ip inet,
  -- So no uso: a hora cheia, para nao repetir a linha.
  use_hour timestamptz
);

CREATE INDEX IF NOT EXISTS idx_access_logs_created ON public.access_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_access_logs_user_created ON public.access_logs (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_access_logs_use_once
  ON public.access_logs (user_id, organization_id, ip, use_hour) NULLS NOT DISTINCT WHERE kind = 'use';

ALTER TABLE public.access_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.access_logs FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_access(p_kind text, p_user_id text, p_organization_id text, p_ip inet)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.access_logs (kind, user_id, organization_id, ip, use_hour)
  VALUES (p_kind, p_user_id, p_organization_id, p_ip,
          CASE WHEN p_kind = 'use' THEN date_trunc('hour', now()) END)
  ON CONFLICT DO NOTHING;
$$;

REVOKE ALL ON FUNCTION public.record_access(text, text, text, inet) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_access(text, text, text, inet) TO service_role;

CREATE OR REPLACE FUNCTION public.prune_access_logs()
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH removed AS (
    DELETE FROM public.access_logs WHERE created_at < now() - interval '6 months' RETURNING 1
  )
  SELECT count(*) FROM removed;
$$;

REVOKE ALL ON FUNCTION public.prune_access_logs() FROM PUBLIC, anon, authenticated, service_role;

-- Todo dia as 04:00 de Brasilia (07:00 UTC). Reagenda se ja existir.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'access-logs-prune-daily';
SELECT cron.schedule('access-logs-prune-daily', '0 7 * * *', 'select public.prune_access_logs()');

-- 2. Eventos de seguranca: 6 meses ---------------------------------------------
CREATE OR REPLACE FUNCTION public.prune_security_events()
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH removed AS (
    DELETE FROM public.security_events WHERE created_at < now() - interval '6 months' RETURNING 1
  )
  SELECT count(*) FROM removed;
$$;

-- 3. Auditoria dos espacos: so acrescenta --------------------------------------
-- Excecao: apagar a propria linha do espaco (cadastro recusado no inicio) leva a
-- auditoria junto pela chave estrangeira; ai o espaco ja nao existe.
CREATE OR REPLACE FUNCTION public.audit_logs_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = OLD.organization_id) THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'A auditoria só acrescenta: não edita nem apaga.' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.audit_logs_immutable() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS audit_logs_no_update ON public.audit_logs;
CREATE TRIGGER audit_logs_no_update
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.audit_logs_immutable();

DROP TRIGGER IF EXISTS audit_logs_no_truncate ON public.audit_logs;
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.audit_logs_immutable();

DROP TRIGGER IF EXISTS audit_logs_no_truncate ON platform.audit_logs;
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON platform.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION platform.audit_logs_immutable();

-- UPDATE fica para o servidor: a gravacao em lote usa ON CONFLICT DO UPDATE, que
-- pede o privilegio mesmo so inserindo; mudar uma linha de verdade cai no gatilho.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.audit_logs FROM anon, authenticated;
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.audit_logs FROM service_role;
