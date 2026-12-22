-- Resumo diario de erros do app dos clientes respeita o "erro conhecido" do
-- painel (doc technical/26 §17, 19/12/2026). O schema platform nao e exposto
-- pela API: o servidor do app le so as impressoes digitais por esta funcao.

CREATE OR REPLACE FUNCTION public.known_error_fingerprints()
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT fingerprint FROM platform.known_errors;
$$;

REVOKE ALL ON FUNCTION public.known_error_fingerprints() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.known_error_fingerprints() TO service_role;
