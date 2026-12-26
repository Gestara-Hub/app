-- Cadastro do aluno pelo link (26/12/2026, doc product/34): a equipe gera um
-- link de uso unico, que vale 3 dias, e a pessoa preenche os proprios dados (e
-- os dos filhos). O codigo e aleatorio e nao leva dado pessoal. Depois de usado,
-- a linha guarda a prova do aceite (texto, versao, data, IP) e os ids dos
-- alunos criados. So o servidor do app le e grava (service_role).

CREATE TABLE IF NOT EXISTS public.student_signup_links (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{16,40}$'),
  created_by text,
  created_by_name text CHECK (created_by_name IS NULL OR length(created_by_name) <= 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  -- Marcado antes de criar os alunos (dois envios ao mesmo tempo: so um passa).
  used_at timestamptz,
  canceled_at timestamptz,
  student_ids text[] NOT NULL DEFAULT '{}',
  -- Prova do aceite: texto e versao dos termos, data, IP e navegador.
  evidence jsonb
);

CREATE INDEX IF NOT EXISTS idx_student_signup_links_org_created
  ON public.student_signup_links (organization_id, created_at DESC);

ALTER TABLE public.student_signup_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_signup_links FROM anon, authenticated;

-- Marca de quem se cadastrou pelo link ("Pelo link" na ficha e o aviso no sino).
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS signup_source text CHECK (signup_source IS NULL OR signup_source IN ('link'));

-- Espaco excluido de vez (platform.purge_space anonimiza e marca 'deleted'): os
-- links saem junto, porque a prova do aceite guarda nome e IP.
CREATE OR REPLACE FUNCTION public.drop_signup_links_of_deleted_space()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.student_signup_links WHERE organization_id = NEW.id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.drop_signup_links_of_deleted_space() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS organizations_drop_signup_links ON public.organizations;
CREATE TRIGGER organizations_drop_signup_links
  AFTER UPDATE OF status ON public.organizations
  FOR EACH ROW WHEN (NEW.status = 'deleted' AND OLD.status IS DISTINCT FROM 'deleted')
  EXECUTE FUNCTION public.drop_signup_links_of_deleted_space();

-- Link que nao virou cadastro (vencido ou cancelado) sai depois de 7 dias.
-- Todo dia as 03:55 de Brasilia (06:55 UTC). Reagenda se ja existir.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'student-signup-links-prune-daily';
SELECT cron.schedule('student-signup-links-prune-daily', '55 6 * * *',
  $$DELETE FROM public.student_signup_links
     WHERE used_at IS NULL AND coalesce(canceled_at, expires_at) < now() - interval '7 days'$$);
