-- Migration: 20261222000139_attachments_quota.sql
-- Armazenamento por espaco (22/12/2026, docs/pendencias.md "Seguranca"):
--   1. Ninguem grava nem le o bucket `attachments` direto com a propria sessao.
--      Antes a politica deixava a pessoa logada enviar para a pasta do espaco
--      pela API do Supabase, sem passar pela rota que confere, limpa e conta o
--      arquivo. Agora so o servidor (chave de servico) mexe no bucket.
--   2. public.organization_attachments_bytes: total dos anexos do espaco, para
--      o limite conferido na rota de envio. So a chave de servico chama.

DROP POLICY IF EXISTS attachments_objects_manage ON storage.objects;

CREATE OR REPLACE FUNCTION public.organization_attachments_bytes(p_org text)
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(sum(size_bytes), 0)::bigint FROM public.attachments WHERE organization_id = p_org;
$$;

REVOKE ALL ON FUNCTION public.organization_attachments_bytes(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.organization_attachments_bytes(text) TO service_role;
