-- =============================================================================
-- Migration: 20261228000143_gateway_credentials_vault.sql
-- Description: chave de API da subconta do Asaas no Vault (28/12/2026, doc
--   product/19 "Chave de API da subconta"), no padrao das credenciais do
--   WhatsApp (migracao 103). Etapa 1 de 2: a chave passa a ser lida do Vault e
--   a coluna organizations.gateway_api_key fica como reserva. Um gatilho copia
--   toda mudanca da coluna para o Vault: cobre a ativacao, a troca da chave, o
--   encerramento da conta (migracao 122), o "Excluir de vez" (129) e a versao
--   antiga do app no ar entre a migracao e o deploy.
--   Etapa 2 (outra migracao, depois de conferir): gravar direto no Vault e
--   remover a coluna.
--   Pode rodar mais de uma vez sem duplicar segredo.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.gateway_credentials (
  organization_id text PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  api_key_secret_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_gateway_credentials_updated_at ON public.gateway_credentials;
CREATE TRIGGER trg_gateway_credentials_updated_at
  BEFORE UPDATE ON public.gateway_credentials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.gateway_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gateway_credentials FROM PUBLIC, anon, authenticated;

-- O segredo sai do Vault junto com a linha (encerrar a conta ou excluir o espaco).
CREATE OR REPLACE FUNCTION public.gateway_credentials_drop_secret()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM vault.secrets WHERE id = OLD.api_key_secret_id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_gateway_credentials_drop_secret ON public.gateway_credentials;
CREATE TRIGGER trg_gateway_credentials_drop_secret
  AFTER DELETE ON public.gateway_credentials
  FOR EACH ROW EXECUTE FUNCTION public.gateway_credentials_drop_secret();

-- Grava (ou troca) a chave do espaco no Vault; vazia, apaga.
CREATE OR REPLACE FUNCTION public.gateway_credentials_store(p_organization_id text, p_api_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_secret uuid;
BEGIN
  IF coalesce(p_api_key, '') = '' THEN
    DELETE FROM public.gateway_credentials WHERE organization_id = p_organization_id;
    RETURN;
  END IF;

  SELECT s.id INTO v_secret
    FROM public.gateway_credentials c
    JOIN vault.secrets s ON s.id = c.api_key_secret_id
   WHERE c.organization_id = p_organization_id;

  IF v_secret IS NOT NULL THEN
    PERFORM vault.update_secret(v_secret, p_api_key);
    UPDATE public.gateway_credentials SET updated_at = now() WHERE organization_id = p_organization_id;
  ELSE
    v_secret := vault.create_secret(p_api_key);
    INSERT INTO public.gateway_credentials (organization_id, api_key_secret_id)
    VALUES (p_organization_id, v_secret)
    ON CONFLICT (organization_id) DO UPDATE SET api_key_secret_id = EXCLUDED.api_key_secret_id;
  END IF;
END;
$$;

-- Coluna -> Vault. Falha ao gravar nao desfaz a operacao: na ativacao a conta ja
-- existe no Asaas e a chave se perderia; a leitura usa a coluna e registra o
-- erro. Falha ao apagar desfaz: conta encerrada nao pode deixar chave guardada.
CREATE OR REPLACE FUNCTION public.organizations_sync_gateway_key()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(NEW.gateway_api_key, '') = '' THEN
    PERFORM public.gateway_credentials_store(NEW.id, NULL);
    RETURN NULL;
  END IF;
  BEGIN
    PERFORM public.gateway_credentials_store(NEW.id, NEW.gateway_api_key);
  EXCEPTION WHEN OTHERS THEN
    -- So o codigo do erro: a mensagem poderia trazer a chave.
    RAISE WARNING 'Vault: chave da subconta do espaco % nao gravada (%)', NEW.id, SQLSTATE;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_organizations_sync_gateway_key ON public.organizations;
CREATE TRIGGER trg_organizations_sync_gateway_key
  AFTER INSERT OR UPDATE OF gateway_api_key ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.organizations_sync_gateway_key();

-- Chaves dos espacos informados. source: 'vault' (normal), 'column' (falta no
-- Vault) ou 'mismatch' (diferentes: vale a coluna, que e onde se grava na etapa 1).
CREATE OR REPLACE FUNCTION public.gateway_api_keys_get(p_organization_ids text[])
RETURNS TABLE (organization_id text, api_key text, source text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT o.id,
         CASE WHEN d.decrypted_secret = o.gateway_api_key THEN d.decrypted_secret ELSE o.gateway_api_key END,
         CASE WHEN d.decrypted_secret IS NULL THEN 'column'
              WHEN d.decrypted_secret = o.gateway_api_key THEN 'vault'
              ELSE 'mismatch' END
    FROM public.organizations o
    LEFT JOIN public.gateway_credentials c ON c.organization_id = o.id
    LEFT JOIN vault.decrypted_secrets d ON d.id = c.api_key_secret_id
   WHERE o.id = ANY (p_organization_ids)
     AND o.gateway_api_key <> '';
$$;

REVOKE ALL ON FUNCTION public.gateway_credentials_drop_secret() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gateway_credentials_store(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.organizations_sync_gateway_key() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gateway_api_keys_get(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gateway_api_keys_get(text[]) TO service_role;

-- Chaves que ja existem.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id, gateway_api_key FROM public.organizations WHERE gateway_api_key <> '' LOOP
    PERFORM public.gateway_credentials_store(r.id, r.gateway_api_key);
  END LOOP;
END;
$$;
