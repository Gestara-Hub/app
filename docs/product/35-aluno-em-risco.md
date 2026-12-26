# Aluno em risco

Data: 26/12/2026 · Status: Decidido e implementado em 26/12/2026 (falta publicar) · Código: `services/clients/studentRiskRules.ts` (regra pura), `services/clients/studentRisk.ts` (leitura do espaço), `clientsService.listAtRisk` e o filtro `risk` de `listPaginated`, `lib/student-risk.ts` (motivos em texto), `features/clients/components/risk-badge.tsx`, grupo `student_risk` em `lib/messages/reminders.ts` · Testes: `services/__tests__/student-risk.test.ts`

## Decisao

O sistema aponta quem está a caminho de sair, para a equipe agir antes. Usa só sinais que já calcula, sem campo novo no aluno e sem migração. Nada sai sozinho: a lista aponta e a equipe decide falar; a automação segue sendo o "Sentimos sua falta" (doc [25](25-lembretes-e-seguranca.md), "Automáticos de relacionamento"). Recurso do Pro (`student_risk`).

## Os sinais

| Sinal | Quando conta |
| --- | --- |
| **Sumiu** (`missing`) | Matrícula ativa há mais de 21 dias, chamada feita na turma nos últimos 21 dias e nenhuma presença no período |
| **Frequência caiu** (`attendance_drop`) | Presença dos últimos 30 dias pelo menos 30 pontos abaixo da dos 60 anteriores, com pelo menos 4 aulas em cada período |
| **Faltas seguidas** (`absence_streak`) | 3 ou mais nas turmas em que está matriculado (justificada interrompe) |
| **Pagamento atrasado** (`overdue`) | Cobrança vencida há mais de 7 dias; só para quem vê o financeiro |
| **Pacote acabou sem renovar** (`package_ended`) | Pacote usado até o fim ou vencido há até 7 dias, sem compra nova (`selectEndingPackages`) |

**Em risco** é quem tem 2 sinais ou mais, ou "Sumiu" (basta sozinho). Um sinal isolado não entra: a cobrança e o "Sentimos sua falta" já cuidam dele, e a lista ficaria grande. "Sumiu" exige chamada feita na turma no período, para o espaço que não usa a chamada não ver todos os alunos em risco.

## Onde aparece
- **Alunos:** opção "Em risco" no filtro de Experimental e Visitante (`/clients?risk=1` abre filtrado) e selo "Em risco" na linha e no card, com os motivos ao passar o mouse ("Sumiu há 23 dias · pagamento atrasado"). No Grátis, a opção aparece desabilitada, com o cadeado e "(Plano Profissional)".
- **Para fazer hoje e sino:** grupo "alunos em risco" (relacionamento, atenção), um item por aluno com os motivos e "Chamar no WhatsApp" pelo modelo "Sentimos sua falta"; menor vai para o responsável. "Avisado" quando saiu um "Sentimos sua falta" nos últimos 7 dias. Quem já está pendente em "Sentimos sua falta" fica só lá. "Lembrar amanhã" e "Ignorar" como os outros lembretes.
- **Professor:** só os alunos das turmas dele, sem o sinal de pagamento.

## Fora (decidido)
- **Muito tempo no mesmo nível:** pouca relação com sair, e varia muito por área.
- **Envio automático:** não há; a equipe decide.

## Alternativas
- **Nota de risco (0 a 100):** descartada; número sem explicação, difícil de confiar. Os motivos em texto dizem o que fazer.
- **Um sinal basta:** descartado; a lista vira a soma dos outros lembretes.
