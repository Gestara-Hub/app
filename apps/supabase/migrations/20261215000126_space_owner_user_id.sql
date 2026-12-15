-- Mensagem da equipe (15/12/2026): o painel abre uma conversa do suporte em
-- nome do dono do espaco, e a conversa e ligada a pessoa por public.users.id
-- (o mesmo id que o "Fale com a gente" usa). A view ganha esse id no fim; as
-- colunas de antes ficam iguais (CREATE OR REPLACE so aceita colunas novas no fim).
CREATE OR REPLACE VIEW platform.space_owners AS
SELECT DISTINCT ON (u.organization_id)
       u.organization_id, u.name AS owner_name, u.email AS owner_email, u.auth_user_id, u.terms_accepted_at, u.terms_version,
       u.id AS owner_user_id
  FROM public.users u
 WHERE u.profile = 'owner' AND u.status = 'active'
 ORDER BY u.organization_id, u.created_at;

-- Ate aqui so o app abria conversa (support_open_thread, com o dono da funcao).
-- O painel passa a abrir tambem, e o protocolo vem desta sequencia.
GRANT USAGE ON SEQUENCE platform.support_thread_number_seq TO platform_app;
