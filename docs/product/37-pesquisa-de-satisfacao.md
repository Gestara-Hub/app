# Pesquisa de satisfação

Data: 28/12/2026 · Status: Decidido e implementado em 28/12/2026 (falta publicar o app; migrações 142 e 145 já em produção) · Código: migração `20261228000142_satisfaction_surveys.sql`, contrato `packages/contracts/src/satisfaction.ts`, `services/communication/satisfactionRules.ts` (regra pura), `satisfactionService.ts` (prévia, rodada, resultado), `services/server/satisfactionSurveyPage.ts` e `app/(marketing)/p/s/[code]/` (página pública), `features/communication/components/satisfaction-view.tsx` (`/reports/satisfaction`), grupos `survey_send` e `survey_low_score` em `lib/messages/reminders.ts` · Testes: `services/__tests__/satisfaction-survey.test.ts`, `services/server/__tests__/satisfactionSurvey.db.test.ts` (banco local)

## Decisão

O espaço pergunta aos alunos, a cada rodada, quanto indicariam o espaço a um amigo (0 a 10) e o que melhorar. A nota vira o NPS (porcentagem de 9 e 10 menos a de 0 a 6). A pesquisa é identificada para a equipe, para ela conversar com quem deu nota baixa; a página avisa "Sua resposta vai para a equipe de {espaço}". Recurso do Pro (`satisfaction_survey`).

## Rodada
- **Quem abre:** proprietário e gerente (`communication:manage`), no botão "Enviar pesquisa" da tela **Satisfação dos alunos** (Relatórios → Retenção). O botão fica junto do resultado, e não em Mensagens como no desenho, para abrir e acompanhar no mesmo lugar.
- **Quem recebe:** aluno ativo com matrícula ativa há 60 dias ou mais, que autorizou o WhatsApp e tem telefone; no máximo uma pesquisa a cada 90 dias. Menor de idade: vai para o responsável. A prévia mostra quantos recebem e quantos ficam fora (recente, matrícula nova, sem autorização).
- **Como sai:**
  - WhatsApp oficial: pela fila, com o modelo "Pesquisa de satisfação" (categoria MARKETING, botão "Responder" para `/p/s/{código}`). Enquanto o modelo está em análise na Meta, a rodada vai para o envio assistido.
  - Envio assistido: um item por aluno no grupo "pesquisa para enviar" dos Lembretes do Painel, com o link; fica "Enviada" depois do envio.

## Página pública
- `/p/s/{código}`, sem login. Código aleatório de 24 letras e números, sem dado pessoal; vale 14 dias.
- Mostra só o nome do espaço; nota de 0 a 10 obrigatória e o comentário opcional (até 1000 caracteres).
- Grava só a resposta deste convite (a exceção controlada de escrita em página pública, como o cadastro pelo link), uma vez; depois diz "já foi respondida". Limite de 20 respostas por hora por IP. O código não vai para a análise de acesso (`lib/analytics-url.ts`).

## Resultado
- **Satisfação dos alunos:** cartões NPS (com a rodada anterior), Respostas (e links no prazo), Notas 9 e 10 e Notas 0 a 6; lista das respostas com busca, filtro por nota e o comentário inteiro; escolha da rodada.
- **Nota baixa:** nota de 0 a 6 nos últimos 14 dias vira o grupo "nota baixa para conversar" nos Lembretes do Painel, com a nota e o começo do comentário e a mensagem pronta para conversar; fica "Conversado" depois da primeira mensagem para o aluno.
- Professor e atendente não veem as respostas nem os grupos (no banco, só proprietário e gerente leem a tabela).

## Dados (LGPD)
- Tabela `satisfaction_surveys` no mundo do espaço (convite e resposta na mesma linha). Sai com o aluno excluído (cascata) e com o espaço excluído de vez (gatilho da migração 142), porque o comentário é texto livre.
- Sai na exportação dos dados do espaço, a do painel admin e a do próprio dono (migração `20261229000145_export_satisfaction_surveys.sql`).

## Fora por agora
- Perguntas próprias do espaço; pesquisa por professor ou turma; lembrete para quem não respondeu; envio automático periódico.
