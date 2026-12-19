-- "Rodar de novo" uma rotina pelo painel admin (doc technical/26 §17,
-- 19/12/2026). Faz a mesma chamada do Supabase Cron (URL e segredo do Vault,
-- nunca no painel). As rotinas sao idempotentes: rodar duas vezes no dia nao
-- duplica nada. So as duas rotinas que o painel mostra em Saude > Rotinas.

CREATE OR REPLACE FUNCTION platform.rerun_routine(p_job text)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF p_job = 'cron.daily' THEN
    RETURN public.run_membership_charges_cron();
  ELSIF p_job = 'cron.online-payments' THEN
    RETURN public.run_online_payments_cron();
  END IF;
  RAISE EXCEPTION 'Rotina desconhecida: %', p_job USING ERRCODE = '22023';
END;
$$;

REVOKE ALL ON FUNCTION platform.rerun_routine(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION platform.rerun_routine(text) TO platform_app;
