-- =============================================================================
-- Migration: 20261210000120_platform_links.sql
-- Description: Mais links da Meta editaveis no painel admin (10/12/2026, doc
--   technical/26 §22): faturamento e verificacao da empresa, alem do pagamento
--   (migracao 118). A leitura do app devolve todo texto de platform.settings com
--   chave terminada em `_url` (links), nunca outro texto da tabela.
-- =============================================================================

INSERT INTO platform.settings (key, value) VALUES
  ('whatsapp.meta_billing_hub_url', to_jsonb('https://business.facebook.com/billing_hub/payment_settings/?asset_id={waba_id}'::text)),
  ('whatsapp.meta_verification_url', to_jsonb('https://business.facebook.com/settings/security-center?business_id={business_id}'::text))
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.platform_switches()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, platform AS $$
  SELECT jsonb_build_object(
    'switches', coalesce((SELECT jsonb_object_agg(key, value) FROM platform.settings WHERE jsonb_typeof(value) = 'boolean'), '{}'::jsonb),
    'rollouts', coalesce((SELECT jsonb_object_agg(feature, jsonb_build_object('mode', mode, 'organizationIds', to_jsonb(organization_ids))) FROM platform.feature_rollouts), '{}'::jsonb),
    'links', coalesce((SELECT jsonb_object_agg(key, value) FROM platform.settings WHERE key LIKE '%\_url' ESCAPE '\' AND jsonb_typeof(value) = 'string'), '{}'::jsonb)
  )
$$;

REVOKE ALL ON FUNCTION public.platform_switches() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_switches() TO service_role;
