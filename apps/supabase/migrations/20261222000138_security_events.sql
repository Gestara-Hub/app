-- Eventos de seguranca (22/12/2026, doc technical/21 §3): uma linha por pedido
-- recusado, arquivo recusado, cadastro barrado, limite estourado, cadastro e
-- entrada. Alimenta a tela Seguranca do painel e a aba Atividade do espaco.
-- Sem e-mail inteiro, texto ou arquivo: so o tipo, a acao, o dominio do e-mail
-- quando e cadastro, e a marca do IP (HMAC do endereco, so para agrupar contas
-- da mesma conexao; o endereco nao e guardado). Guarda 90 dias.

CREATE TABLE IF NOT EXISTS public.security_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- denied | upload_refused | signup_blocked | rate_limited | signup | login
  kind text NOT NULL CHECK (kind IN ('denied', 'upload_refused', 'signup_blocked', 'rate_limited', 'signup', 'login')),
  organization_id text REFERENCES public.organizations(id) ON DELETE SET NULL,
  user_id text,
  -- Acao ou rota chamada ("clients.create", "upload.type", "signup").
  event text NOT NULL CHECK (length(event) BETWEEN 1 AND 120),
  -- Motivo curto ("e-mail temporário", "tipo de arquivo") ou dominio do e-mail.
  detail text CHECK (detail IS NULL OR length(detail) <= 300),
  ip_mark text CHECK (ip_mark IS NULL OR length(ip_mark) <= 32)
);

CREATE INDEX IF NOT EXISTS idx_security_events_created ON public.security_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_org_created
  ON public.security_events (organization_id, created_at DESC) WHERE organization_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_security_events_user_created
  ON public.security_events (user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_security_events_ip_created
  ON public.security_events (ip_mark, created_at DESC) WHERE ip_mark IS NOT NULL;

-- So o servidor do app grava (service_role); o painel so le.
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_events FROM anon, authenticated;
GRANT SELECT ON public.security_events TO platform_app;
DROP POLICY IF EXISTS security_events_platform_app_select ON public.security_events;
CREATE POLICY security_events_platform_app_select ON public.security_events FOR SELECT TO platform_app USING (true);

-- Retencao: 90 dias.
CREATE OR REPLACE FUNCTION public.prune_security_events()
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH removed AS (
    DELETE FROM public.security_events WHERE created_at < now() - interval '90 days' RETURNING 1
  )
  SELECT count(*) FROM removed;
$$;

REVOKE ALL ON FUNCTION public.prune_security_events() FROM public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;

-- Todo dia as 03:55 de Brasilia (06:55 UTC). Reagenda se ja existir.
select cron.unschedule(jobid) from cron.job where jobname = 'security-events-prune-daily';
select cron.schedule('security-events-prune-daily', '55 6 * * *', 'select public.prune_security_events()');
