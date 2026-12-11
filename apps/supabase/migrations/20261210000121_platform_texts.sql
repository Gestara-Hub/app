-- =============================================================================
-- Migration: 20261210000121_platform_texts.sql
-- Description: Textos da plataforma editaveis no painel admin (10/12/2026, doc
--   technical/26 §22): e-mail de suporte, Instagram e a cota de respostas
--   gratis da Meta. A leitura do app passa a devolver todos os textos de
--   platform.settings em `texts` (a tabela nunca guarda segredo); `links`
--   segue igual. Os booleanos ja voltavam todos em `switches` (inclui a oferta
--   "subscription.scale_on_sale"). Sem linha, vale o padrao do codigo.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.platform_switches()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, platform AS $$
  SELECT jsonb_build_object(
    'switches', coalesce((SELECT jsonb_object_agg(key, value) FROM platform.settings WHERE jsonb_typeof(value) = 'boolean'), '{}'::jsonb),
    'rollouts', coalesce((SELECT jsonb_object_agg(feature, jsonb_build_object('mode', mode, 'organizationIds', to_jsonb(organization_ids))) FROM platform.feature_rollouts), '{}'::jsonb),
    'links', coalesce((SELECT jsonb_object_agg(key, value) FROM platform.settings WHERE key LIKE '%\_url' ESCAPE '\' AND jsonb_typeof(value) = 'string'), '{}'::jsonb),
    'texts', coalesce((SELECT jsonb_object_agg(key, value) FROM platform.settings WHERE jsonb_typeof(value) = 'string'), '{}'::jsonb)
  )
$$;

REVOKE ALL ON FUNCTION public.platform_switches() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_switches() TO service_role;
