-- =============================================================================
-- Migration: 20261207000116_pilot_space_audit.sql
-- Description: Espaco posto ou tirado do piloto de uma novidade (painel,
--   Configuracoes) registra tambem na Auditoria do espaco, como as outras
--   acoes do suporte (autor "Suporte do GestaraHub", origem platform). O
--   papel do painel nao escreve no `public`: grava por esta funcao.
-- =============================================================================

CREATE OR REPLACE FUNCTION platform.record_pilot_change(
  p_org text, p_feature text, p_feature_label text, p_added boolean
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, platform AS $$
DECLARE
  v_label text := 'Suporte do GestaraHub';
BEGIN
  PERFORM 1 FROM public.organizations WHERE id = p_org;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.audit_logs (id, organization_id, actor, action, target, summary, changes, security, source)
  VALUES (gen_random_uuid(), p_org,
          jsonb_build_object('kind', 'system', 'userId', 'platform', 'name', v_label, 'profile', 'owner'),
          'updated', jsonb_build_object('type', 'settings', 'id', p_feature, 'label', p_feature_label),
          v_label || CASE WHEN p_added
            THEN ' liberou a novidade "' || p_feature_label || '" para este espaço (piloto)'
            ELSE ' tirou este espaço do piloto da novidade "' || p_feature_label || '"' END,
          NULL, true, 'platform');
END $$;

REVOKE ALL ON FUNCTION platform.record_pilot_change(text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_pilot_change(text, text, text, boolean) TO platform_app;
