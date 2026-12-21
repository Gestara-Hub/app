-- =============================================================================
-- Migration: 20261221000136_end_sessions_after_password_reset.sql
-- Description: Revisao de seguranca de 21/12/2026. Trocar a senha pelo link de
--   redefinicao encerra as sessoes abertas em todos os aparelhos, os aparelhos
--   lembrados e as provas de segundo fator (quem roubou a senha antiga sai).
--   A troca de e-mail ja fazia isso (use_email_login, migracao 88).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.end_user_sessions(p_auth uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
BEGIN
  DELETE FROM auth.sessions WHERE user_id = p_auth;
  DELETE FROM public.trusted_devices WHERE auth_user_id = p_auth;
  DELETE FROM public.two_factor_sessions WHERE auth_user_id = p_auth;
END $$;

REVOKE ALL ON FUNCTION public.end_user_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.end_user_sessions(uuid) TO service_role;
