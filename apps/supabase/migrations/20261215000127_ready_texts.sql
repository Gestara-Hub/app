-- =============================================================================
-- Migration: 20261215000127_ready_texts.sql
-- Description: "Textos prontos" do painel (15/12/2026). As respostas prontas
--   do suporte (platform.support_macros) passam a guardar tambem os textos da
--   "Mensagem ao dono":
--   - kind: support_reply (resposta numa conversa) ou team_message (carta da
--     equipe, com assunto);
--   - subject: assunto do e-mail (so team_message);
--   - is_default/default_key: textos padrao, criados aqui, que o painel nao
--     edita nem exclui (so duplica). A trava vale no banco para o platform_app;
--     migracoes (dono do banco) seguem podendo ajustar os padroes.
--   {nome} vira o primeiro nome da pessoa e {espaço} o nome do espaco.
-- =============================================================================

ALTER TABLE platform.support_macros
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'support_reply' CHECK (kind IN ('support_reply', 'team_message')),
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS default_key text UNIQUE;

CREATE INDEX IF NOT EXISTS idx_support_macros_kind ON platform.support_macros (kind, title);

CREATE OR REPLACE FUNCTION platform.guard_default_ready_texts()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user <> 'platform_app' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_default OR NEW.default_key IS NOT NULL THEN
      RAISE EXCEPTION 'Texto padrão só entra por migração.' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.is_default THEN
    RAISE EXCEPTION 'Texto padrão não pode ser editado nem excluído.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.is_default OR NEW.default_key IS NOT NULL) THEN
    RAISE EXCEPTION 'Texto padrão só entra por migração.' USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

DROP TRIGGER IF EXISTS support_macros_guard_defaults ON platform.support_macros;
CREATE TRIGGER support_macros_guard_defaults
  BEFORE INSERT OR UPDATE OR DELETE ON platform.support_macros
  FOR EACH ROW EXECUTE FUNCTION platform.guard_default_ready_texts();

INSERT INTO platform.support_macros (kind, title, subject, body, is_default, default_key) VALUES
  ('team_message', 'Boas-vindas a quem ainda não começou', 'Obrigado por criar seu espaço no GestaraHub',
   E'Oi, {nome}, tudo bem?\n\nVi que você criou o {espaço} no GestaraHub e quis agradecer pessoalmente pela confiança.\n\nFicou alguma dúvida ou algo travou na hora de começar? Se quiser, posso montar com você a primeira turma e cadastrar os alunos juntos, numa chamada rápida.\n\nÉ só responder este e-mail que eu te ajudo.\n\nUm abraço,',
   true, 'team_message.welcome_not_started'),
  ('team_message', 'Primeiros passos depois da primeira turma', 'Sua primeira turma está no ar',
   E'Oi, {nome}, tudo bem?\n\nVi que a primeira turma do {espaço} já está criada. Parabéns pelo começo!\n\nOs próximos passos que mais ajudam no dia a dia são fazer a chamada das aulas e gerar as cobranças dos alunos. Se quiser, te mostro os dois numa chamada rápida.\n\nQualquer dúvida, é só responder este e-mail.\n\nUm abraço,',
   true, 'team_message.first_steps'),
  ('team_message', 'Sentimos sua falta', 'Podemos ajudar com o {espaço}?',
   E'Oi, {nome}, tudo bem?\n\nFaz um tempo que você não entra no GestaraHub e quis saber se ficou alguma dificuldade pelo caminho.\n\nSe algo não funcionou como você esperava, me conta. Sua resposta ajuda a gente a melhorar, e posso te ajudar a retomar a configuração do {espaço} quando for bom para você.\n\nUm abraço,',
   true, 'team_message.miss_you'),
  ('team_message', 'Ajuda com o pagamento online', 'Precisa de ajuda com o pagamento online?',
   E'Oi, {nome}, tudo bem?\n\nVi que você começou a abrir a conta de recebimento do {espaço}, para cobrar online com Pix e cartão, e ela ainda não foi concluída.\n\nSe travou em algum documento ou etapa, me conta onde parou que eu te ajudo a terminar.\n\nUm abraço,',
   true, 'team_message.online_payments_help'),
  ('team_message', 'Como está sendo usar o GestaraHub?', 'Como está sendo usar o GestaraHub?',
   E'Oi, {nome}, tudo bem?\n\nVocê já usa o GestaraHub no {espaço} há algumas semanas e eu queria ouvir você.\n\nO que está funcionando bem? E o que poderia ser mais simples? Pode responder do seu jeito, em poucas linhas mesmo. Lemos tudo.\n\nUm abraço,',
   true, 'team_message.feedback'),
  ('support_reply', 'Recebemos e estamos vendo', NULL,
   E'Oi, {nome}! Recebemos sua mensagem e já estamos olhando. Assim que tivermos novidade, respondemos por aqui e por e-mail.',
   true, 'support_reply.received'),
  ('support_reply', 'Resolvido, pode conferir?', NULL,
   E'Oi, {nome}! Fizemos o ajuste. Pode conferir se agora está tudo certo? Se algo ainda não estiver como esperado, é só responder esta mensagem.',
   true, 'support_reply.resolved'),
  ('support_reply', 'Precisamos de mais detalhes', NULL,
   E'Oi, {nome}! Para entender melhor, pode nos contar em qual tela isso aconteceu, o que você tentou fazer e o que apareceu na tela? Com isso conseguimos resolver mais rápido.',
   true, 'support_reply.need_details')
ON CONFLICT (default_key) DO NOTHING;
