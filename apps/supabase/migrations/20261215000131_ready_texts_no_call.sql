-- =============================================================================
-- Migration: 20261215000131_ready_texts_no_call.sql
-- Description: os textos prontos padrao deixam de oferecer "chamada rápida"
--   (15/12/2026): ligar no primeiro contato afasta, e "chamada" se confunde com
--   a chamada da aula. A ajuda passa a ser por escrito. So muda os 2 padroes;
--   copias feitas pela equipe ficam como estao.
-- =============================================================================

UPDATE platform.support_macros
   SET body = E'Oi, {nome}, tudo bem?\n\nVi que você criou o {espaço} no GestaraHub e quis agradecer pela confiança.\n\nPara começar, basta uma turma e dois ou três alunos. O resto você completa aos poucos.\n\nFicou alguma dúvida ou algo travou? Responda este e-mail contando onde parou, e eu te mando o passo a passo.\n\nUm abraço,'
 WHERE default_key = 'team_message.welcome_not_started' AND is_default;

UPDATE platform.support_macros
   SET body = E'Oi, {nome}, tudo bem?\n\nVi que a primeira turma do {espaço} já está criada. Parabéns pelo começo!\n\nOs próximos passos que mais ajudam no dia a dia são registrar a presença nas aulas e gerar as cobranças dos alunos. Em Ajuda, no menu do seu usuário, você vê como fazer cada um, direto na tela.\n\nQualquer dúvida, é só responder este e-mail.\n\nUm abraço,'
 WHERE default_key = 'team_message.first_steps' AND is_default;
