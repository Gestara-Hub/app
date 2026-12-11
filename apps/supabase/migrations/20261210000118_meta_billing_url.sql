-- =============================================================================
-- Migration: 20261210000118_meta_billing_url.sql
-- Description: Link do pagamento na Meta editavel no painel admin (10/12/2026,
--   doc technical/07 §1.6). Texto em platform.settings; `{waba_id}` vira o id
--   da conta do WhatsApp de cada espaco. A leitura do app passa a devolver
--   tambem este texto (so esta chave, nunca outro texto da tabela).
-- =============================================================================

INSERT INTO platform.settings (key, value) VALUES
  ('whatsapp.meta_billing_url', to_jsonb('https://business.facebook.com/billing_hub/payment_settings/?asset_id={waba_id}'::text))
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.platform_switches()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, platform AS $$
  SELECT jsonb_build_object(
    'switches', coalesce((SELECT jsonb_object_agg(key, value) FROM platform.settings WHERE jsonb_typeof(value) = 'boolean'), '{}'::jsonb),
    'rollouts', coalesce((SELECT jsonb_object_agg(feature, jsonb_build_object('mode', mode, 'organizationIds', to_jsonb(organization_ids))) FROM platform.feature_rollouts), '{}'::jsonb),
    'links', coalesce((SELECT jsonb_object_agg(key, value) FROM platform.settings WHERE key IN ('whatsapp.meta_billing_url') AND jsonb_typeof(value) = 'string'), '{}'::jsonb)
  )
$$;

REVOKE ALL ON FUNCTION public.platform_switches() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_switches() TO service_role;
