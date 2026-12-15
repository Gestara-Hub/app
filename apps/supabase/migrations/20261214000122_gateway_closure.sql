-- Encerramento da conta de recebimento (Zona de perigo, 14/12/2026, doc
-- product/24 §8.1). O dono pede no app (settings.onlinePayments.closure com
-- status 'requested', gravado pelo servidor do app); a equipe encerra a subconta
-- no painel do Asaas e marca aqui:
--   'close'  -> closure.status = 'closed', cobranca online desligada e a chave
--               da subconta apagada (nada mais chama o Asaas por este espaco);
--   'cancel' -> tira o pedido (o dono desistiu pelo suporte ou foi engano).
-- Registra na Auditoria do espaco e na do painel, como set_space_status.

CREATE OR REPLACE FUNCTION platform.set_gateway_closure(
  p_org text, p_action text, p_reason text, p_admin uuid, p_admin_name text, p_ip text, p_ua text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, platform AS $$
DECLARE
  v_settings jsonb;
  v_closure jsonb;
  v_label text := 'Suporte do GestaraHub';
BEGIN
  IF p_action NOT IN ('close', 'cancel') THEN RAISE EXCEPTION 'Ação inválida.' USING ERRCODE = '22023'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'Diga o motivo.' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(settings, '{}'::jsonb) INTO v_settings FROM public.organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Espaço não encontrado.' USING ERRCODE = 'P0002'; END IF;
  v_closure := v_settings #> '{onlinePayments,closure}';
  IF v_closure IS NULL OR v_closure->>'status' <> 'requested' THEN
    RAISE EXCEPTION 'Este espaço não tem pedido de encerramento em aberto.' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'close' THEN
    v_settings := jsonb_set(v_settings, '{onlinePayments,enabled}', 'false'::jsonb, true);
    v_settings := jsonb_set(v_settings, '{onlinePayments,closure}',
      v_closure || jsonb_build_object('status', 'closed', 'closedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')), true);
    UPDATE public.organizations SET settings = v_settings, gateway_api_key = NULL WHERE id = p_org;
  ELSE
    v_settings := v_settings #- '{onlinePayments,closure}';
    UPDATE public.organizations SET settings = v_settings WHERE id = p_org;
  END IF;

  INSERT INTO public.audit_logs (id, organization_id, actor, action, target, summary, changes, security, source)
  VALUES (gen_random_uuid(), p_org,
          jsonb_build_object('kind', 'system', 'userId', 'platform', 'name', v_label, 'profile', 'owner'),
          'updated', jsonb_build_object('type', 'settings', 'label', 'Conta de recebimento'),
          v_label || CASE p_action WHEN 'close' THEN ' encerrou a conta de recebimento no parceiro' ELSE ' cancelou o pedido de encerramento da conta de recebimento' END,
          NULL, true, 'platform');
  INSERT INTO platform.audit_logs (admin_id, admin_name, action, organization_id, target, reason, before, after, ip, user_agent)
  VALUES (p_admin, p_admin_name, CASE p_action WHEN 'close' THEN 'gateway.close' ELSE 'gateway.close_cancel' END, p_org,
          '{}'::jsonb, p_reason, jsonb_build_object('closure', v_closure),
          jsonb_build_object('closure', v_settings #> '{onlinePayments,closure}'), p_ip, p_ua);
END $$;

REVOKE ALL ON FUNCTION platform.set_gateway_closure(text, text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION platform.set_gateway_closure(text, text, text, uuid, text, text, text) TO platform_app;
