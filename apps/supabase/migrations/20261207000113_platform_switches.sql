-- =============================================================================
-- Migration: 20261207000113_platform_switches.sql
-- Description: Configuracoes da plataforma (07/12/2026, doc technical/26):
--   interruptores de emergencia (booleanos em platform.settings) e liberacao
--   por espaco de novidades grandes (platform.feature_rollouts). O painel admin
--   grava; o app le tudo numa chamada so, `public.platform_switches()`.
-- =============================================================================

-- Interruptores de emergencia: ligados por padrao.
INSERT INTO platform.settings (key, value) VALUES
  ('online_payments.charges_enabled', 'true'::jsonb),
  ('online_payments.withdrawals_enabled', 'true'::jsonb),
  ('whatsapp.official_sending_enabled', 'true'::jsonb),
  ('events.public_signup_enabled', 'true'::jsonb),
  ('signup.new_spaces_enabled', 'true'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Liberacao por espaco: 'off' ninguem, 'pilot' so a lista, 'all' todos.
CREATE TABLE IF NOT EXISTS platform.feature_rollouts (
  feature text PRIMARY KEY,
  mode text NOT NULL DEFAULT 'off' CHECK (mode IN ('off', 'pilot', 'all')),
  organization_ids text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO platform.feature_rollouts (feature, mode) VALUES ('student_area', 'off')
ON CONFLICT (feature) DO NOTHING;

ALTER TABLE platform.feature_rollouts ENABLE ROW LEVEL SECURITY;
CREATE POLICY feature_rollouts_platform_app ON platform.feature_rollouts FOR ALL TO platform_app USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON platform.feature_rollouts TO platform_app;

-- Leitura do app: so os booleanos de platform.settings (nunca segredo ali) e as liberacoes.
CREATE OR REPLACE FUNCTION public.platform_switches()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, platform AS $$
  SELECT jsonb_build_object(
    'switches', coalesce((SELECT jsonb_object_agg(key, value) FROM platform.settings WHERE jsonb_typeof(value) = 'boolean'), '{}'::jsonb),
    'rollouts', coalesce((SELECT jsonb_object_agg(feature, jsonb_build_object('mode', mode, 'organizationIds', to_jsonb(organization_ids))) FROM platform.feature_rollouts), '{}'::jsonb)
  )
$$;

REVOKE ALL ON FUNCTION public.platform_switches() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_switches() TO service_role;

-- A funcao da migracao 112 deu lugar a esta.
DROP FUNCTION IF EXISTS public.online_payments_new_accounts_enabled();
