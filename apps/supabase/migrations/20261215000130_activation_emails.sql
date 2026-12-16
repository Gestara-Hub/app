-- E-mails automaticos para quem criou o espaco e parou (15/12/2026, doc
-- product/33). A rotina fica no painel (`/api/cron/activation`, dia util, 9h de
-- Brasilia) e nasce DESLIGADA: sem `activation_emails` em platform.settings,
-- nada sai. Quem recebe e decidido em @gestarahub/core/activation-emails.

-- 1. Enviados: a linha e gravada ANTES do envio, entao duas execucoes juntas
--    nunca mandam o mesmo e-mail duas vezes.
CREATE TABLE IF NOT EXISTS platform.activation_emails (
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- 1º ou 2º e-mail do espaco.
  attempt smallint NOT NULL CHECK (attempt IN (1, 2)),
  step text NOT NULL CHECK (step IN ('start', 'class', 'students', 'enroll', 'question')),
  -- Link "Nao quero receber estas dicas". Nao diz nada sobre o espaco.
  unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  -- Nulo enquanto envia; falso se o SES recusou (conta como tentativa).
  delivered_to_ses boolean,
  PRIMARY KEY (organization_id, attempt)
);

-- 2. Espacos que nao recebem mais: pelo dono (link) ou pela equipe (painel).
CREATE TABLE IF NOT EXISTS platform.activation_email_stops (
  organization_id text PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  stopped_at timestamptz NOT NULL DEFAULT now(),
  stopped_by text NOT NULL CHECK (stopped_by IN ('owner', 'team')),
  admin_name text
);

ALTER TABLE platform.activation_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.activation_email_stops ENABLE ROW LEVEL SECURITY;
CREATE POLICY activation_emails_platform_app ON platform.activation_emails FOR ALL TO platform_app USING (true) WITH CHECK (true);
CREATE POLICY activation_email_stops_platform_app ON platform.activation_email_stops FOR ALL TO platform_app USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON platform.activation_emails TO platform_app;
GRANT SELECT, INSERT, DELETE ON platform.activation_email_stops TO platform_app;

-- 3. Espacos que podem receber, com o que o painel nao le direto (so contagens
--    e datas, nenhum dado de aluno). Fora: inativo, em exclusao, agendamento,
--    sem dono, parado, com matricula, com conversa no suporte (a pessoa
--    escreveu ou a equipe ja mandou a Mensagem ao dono) e e-mail de teste.
CREATE OR REPLACE FUNCTION platform.activation_candidates(p_since timestamptz)
RETURNS TABLE (
  organization_id text, name text, created_at timestamptz, area text, custom_billing text,
  owner_name text, owner_email text,
  classes int, students int, enrollments int, last_record_at timestamptz,
  emails_sent int, first_step text, last_email_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, platform AS $$
  SELECT o.id, o.name, o.created_at, o.class_segment, o.custom_segment_billing,
         w.owner_name, w.owner_email,
         (SELECT count(*) FROM public.class_groups g WHERE g.organization_id = o.id)::int,
         (SELECT count(*) FROM public.clients c WHERE c.organization_id = o.id)::int,
         0,
         (SELECT max(r.at) FROM (
            SELECT max(g.created_at) AS at FROM public.class_groups g WHERE g.organization_id = o.id
            UNION ALL SELECT max(c.created_at) FROM public.clients c WHERE c.organization_id = o.id
            UNION ALL SELECT max(p.created_at) FROM public.plans p WHERE p.organization_id = o.id
            UNION ALL SELECT max(k.created_at) FROM public.lesson_packages k WHERE k.organization_id = o.id) r),
         (SELECT count(*) FROM platform.activation_emails e WHERE e.organization_id = o.id)::int,
         (SELECT e.step FROM platform.activation_emails e WHERE e.organization_id = o.id AND e.attempt = 1),
         (SELECT max(e.sent_at) FROM platform.activation_emails e WHERE e.organization_id = o.id)
    FROM public.organizations o
    JOIN platform.space_owners w ON w.organization_id = o.id
   WHERE o.status = 'active' AND o.model = 'classes'
     -- O mesmo prazo de ACTIVATION_MAX_AGE_DAYS, com folga do fuso.
     AND o.created_at >= greatest(p_since, now() - interval '32 days')
     AND w.owner_email IS NOT NULL
     AND w.owner_email !~* '\.(test|example|invalid|localhost)$'
     AND NOT EXISTS (SELECT 1 FROM public.enrollments n WHERE n.organization_id = o.id)
     AND NOT EXISTS (SELECT 1 FROM platform.activation_email_stops s WHERE s.organization_id = o.id)
     AND NOT EXISTS (SELECT 1 FROM platform.support_threads t WHERE t.organization_id = o.id AND t.status <> 'bot')
   ORDER BY o.created_at;
$$;
REVOKE ALL ON FUNCTION platform.activation_candidates(timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION platform.activation_candidates(timestamptz) TO platform_app;

-- 4. "Nao quero receber estas dicas": o app chama com o codigo do link. Devolve
--    falso se o codigo nao existe. Parar de novo nao muda nada.
CREATE OR REPLACE FUNCTION public.stop_activation_emails(p_token uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, platform AS $$
DECLARE v_org text;
BEGIN
  SELECT e.organization_id INTO v_org FROM platform.activation_emails e WHERE e.unsubscribe_token = p_token;
  IF v_org IS NULL THEN RETURN false; END IF;
  INSERT INTO platform.activation_email_stops (organization_id, stopped_by) VALUES (v_org, 'owner')
  ON CONFLICT (organization_id) DO NOTHING;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.stop_activation_emails(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stop_activation_emails(uuid) TO service_role;
