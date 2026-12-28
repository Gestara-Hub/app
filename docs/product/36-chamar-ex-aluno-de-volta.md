# Chamar ex-aluno de volta

Data: 28/12/2026 · Status: Decidido e implementado em 28/12/2026 (falta publicar) · Código: `services/clients/formerStudentRules.ts` (regra pura), `services/clients/formerStudents.ts`, `clientsService.listFormer` e o filtro `former` de `listPaginated`, grupo `win_back` em `lib/messages/reminders.ts`, modelo `win_back` em `lib/whatsapp/master-templates.ts` · Testes: `services/__tests__/former-students.test.ts`

## Decisao

O sistema lembra a equipe de chamar quem saiu, uma vez por saída, com o motivo à vista. Usa o que a matrícula já guarda (`canceledAt` e `cancellationReason`), sem migração. Recurso do Pro (`win_back`). O envio é manual: mensagem automática para quem saiu é a que mais gera denúncia de spam no número oficial, e a equipe vê o motivo antes de decidir.

## Quem é ex-aluno
- A última matrícula foi encerrada entre **30 e 180 dias** atrás. Antes de 30 é cedo; depois de 180 a chance de voltar é pequena.
- A troca de turma (`movedToClassGroupId`) não é saída.
- Sem outra matrícula ativa e sem pacote em uso (ativo, com aula sobrando e dentro da validade).
- O cadastro pode estar ativo ou inativo.

## Onde aparece
- **Alunos:** opção "Ex-alunos" no filtro de Experimental, Visitante e Em risco (`/clients?former=1` abre filtrado). Escolher a opção mostra ativos e inativos. No Grátis, a opção aparece desabilitada, com o cadeado e "(Plano Profissional)".
- **Para fazer hoje e sino:** grupo "ex-alunos para chamar de volta" (relacionamento, informativo), um item por saída com "Saiu há 38 dias · Mudou de horário" e "Chamar de volta no WhatsApp" pelo modelo "Chamar ex-aluno de volta". Depois de chamado fica "Chamado" e não volta (um novo lembrete só numa nova saída). Só quem autorizou mensagem no WhatsApp; menor vai para o responsável.
- **Mensagens:** modelo manual "Chamar ex-aluno de volta", na família dos modelos mestres (texto fixo, categoria MARKETING na Meta).
- **Professor:** só os alunos das turmas dele (o mesmo recorte dos outros lembretes).

## Fora (decidido)
- Oferta ou desconto de volta: pede uma regra de preço.
- Segunda tentativa em 90 dias: só se a primeira der resultado.
- Envio automático.
