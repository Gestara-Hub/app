-- =============================================================================
-- Migration: 20261210000119_message_log_groups.sql
-- Description: Historico de mensagens agrupado por aluno (10/12/2026, doc
--   product/25). Uma linha por aluno (ou por telefone, sem aluno ligado) com
--   os mesmos filtros da lista, paginada no banco. SECURITY INVOKER: vale a
--   leitura de `message_logs` de quem chama (RLS do espaco e do perfil).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.message_log_groups(
  p_organization_id text,
  p_status text DEFAULT NULL,
  p_trigger text DEFAULT NULL,
  p_kind text DEFAULT NULL,
  p_date_from timestamptz DEFAULT NULL,
  p_date_to timestamptz DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_phone_search text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  client_id text,
  phone_key text,
  recipient_name text,
  recipient_phone text,
  message_count bigint,
  failed_count bigint,
  last_sent_at timestamptz,
  total_groups bigint,
  total_messages bigint
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH filtered AS (
    SELECT m.id, m.client_id, m.recipient_name, m.recipient_phone, m.status, m.sent_at
    FROM public.message_logs m
    WHERE m.organization_id = p_organization_id
      AND (p_status IS NULL OR m.status = p_status)
      AND (p_trigger IS NULL OR m.trigger = p_trigger)
      AND (
        p_kind IS NULL
        OR (p_kind = 'manual' AND m.trigger = 'manual_broadcast')
        OR (p_kind = 'billing' AND m.category = 'billing')
        OR (p_kind = 'retention' AND m.category = 'retention')
        OR (p_kind = 'notices' AND m.category = 'administrative' AND m.trigger <> 'manual_broadcast')
      )
      AND (p_date_from IS NULL OR m.sent_at >= p_date_from)
      AND (p_date_to IS NULL OR m.sent_at <= p_date_to)
      AND (
        p_search IS NULL
        OR m.recipient_name ILIKE p_search
        OR m.content ILIKE p_search
        OR (p_phone_search IS NOT NULL AND m.recipient_phone ILIKE p_phone_search)
      )
  ),
  grouped AS (
    SELECT
      f.client_id,
      CASE WHEN f.client_id IS NULL THEN f.recipient_phone END AS phone_key,
      (array_agg(f.recipient_name ORDER BY f.sent_at DESC, f.id DESC))[1] AS recipient_name,
      (array_agg(f.recipient_phone ORDER BY f.sent_at DESC, f.id DESC))[1] AS recipient_phone,
      count(*) AS message_count,
      count(*) FILTER (WHERE f.status = 'failed') AS failed_count,
      max(f.sent_at) AS last_sent_at
    FROM filtered f
    GROUP BY f.client_id, CASE WHEN f.client_id IS NULL THEN f.recipient_phone END
  )
  SELECT
    g.client_id, g.phone_key, g.recipient_name, g.recipient_phone, g.message_count, g.failed_count, g.last_sent_at,
    count(*) OVER () AS total_groups,
    sum(g.message_count) OVER ()::bigint AS total_messages
  FROM grouped g
  ORDER BY g.last_sent_at DESC, g.client_id NULLS LAST, g.phone_key
  LIMIT greatest(1, least(p_limit, 100)) OFFSET greatest(0, p_offset)
$$;

REVOKE ALL ON FUNCTION public.message_log_groups(text, text, text, text, timestamptz, timestamptz, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.message_log_groups(text, text, text, text, timestamptz, timestamptz, text, text, integer, integer) TO authenticated, service_role;
