# Dias sem aula e exceções de calendário

Data: 10/12/2026 · Status: Feito (etapa 1 em 10/12/2026, etapa 2 em 19/12/2026); etapa 3 proposta · Código: `packages/contracts/src/schedule-exception.ts`, `packages/core/src/schedule-exceptions.ts` (regra e feriados), `services/classes/sessionCalendar.ts` (leitura única), `services/classes/scheduleExceptionsService.ts` (prévia, gravar, remover, reativar), `features/turmas/components/schedule-exception-drawer.tsx` (gaveta única), `features/turmas/components/schedule-exceptions-card.tsx` (lista em Configurações > Horários e na turma), `features/turmas/components/session-detail-view.tsx` (aula cancelada e alterada), `services/classes/sessionChangesService.ts` e `features/turmas/components/change-session-dialog.tsx` (aula alterada), migrações `20261210000117_schedule_exceptions.sql` e `20261219000132_session_changes.sql` · Testes: `packages/core/test/schedule-exceptions.test.ts`, `services/__tests__/schedule-exceptions.test.ts`, `packages/core/test/certificate.test.ts` (aula cancelada no certificado), `services/__tests__/session-change.test.ts` (aula alterada), `services/world/__tests__/flows2.db.test.ts` (dias sem aula e aula alterada no banco)

## Decisão

O calendário de uma turma é o **horário semanal mais uma lista de exceções**. Cancelar uma aula, parar uma turma por uns dias, ausência de quem dá a aula, feriado e recesso são a mesma coisa: uma exceção, com três escolhas.

| Escolha | Opções |
| --- | --- |
| O quê | Sem aula (etapa 1) · Aula alterada (etapa 2) · Aula extra (etapa 3) |
| Para quem | Uma aula · Uma turma · Um professor · O espaço todo |
| Quando | Um dia · Um período |

Três regras valem para todas:

1. **A mais específica vence.** Aula > turma > professor > espaço. Assim "a turma que abre no feriado" é só uma exceção de aula por cima do feriado ("Reativar aula"). Empate na mesma força: fica sem aula.
2. **Uma leitura só.** Toda tela e todo cálculo que pergunta "que aulas existem" lê `calendarSessions` / `heldSessions` (`services/classes/sessionCalendar.ts`): calendário, chamada, frequência, faltas seguidas, próxima aula, pagamento por aula, lembrete de chamada em aberto, conflito de substituto e certificado.
3. **Uma consequência só.** Gravar uma exceção passa por um único caminho (`applyCancellation`), e a tela mostra antes o que vai acontecer (`previewScheduleException`).

Decisões do dono (10/12/2026), todas na recomendação:

- **Reposição ("Aula extra"):** o modelo fica pronto (`kind`), a tela só quando o produto decidir ter reposição.
- **"Um professor" entra já na etapa 1.**
- **Aula avulsa:** a cobrança em aberto é cancelada pelo sistema, com a nota "Aula cancelada" (e o Pix ou link dela). A paga não muda sozinha: a confirmação lista as pagas e pergunta manter ou estornar; o estorno abre na janela de sempre, uma por vez.
- **Reserva e experimental:** saem da aula.
- **Pacote:** aula cancelada não gasta aula. Se a chamada já tinha sido feita, cancelar apaga as marcações e devolve as aulas ao pacote.
- **Pagamento de quem dá a aula:** a aula cancelada sai do "por aula". Fixo, por aluno e percentual não mudam. Mês já fechado fica como foi fechado (a prévia avisa).
- **Na tela:** a aula continua no calendário, riscada, como "Cancelada", com o motivo, sem chamada e com "Reativar aula". Não conta na frequência, nas faltas seguidas, na frequência mínima nem em "Próxima aula".
- **Feriado:** fecha o espaço todo; a exceção é por aula. O sistema sugere os feriados nacionais (e Carnaval e Corpus Christi) e nada fecha sozinho. "Adicionar" aceita um dia ou um período.
- **Mensalidade e curso:** não mudam. Não há reposição e o fim do curso não anda. No certificado, a aula cancelada sai do total de aulas e da carga horária.
- **Aula passada** também pode ser cancelada.
- **Quem pode:** quem gerencia turmas (`classes:manage`). O professor vê a aula cancelada e não cancela.
- **Aviso:** nada é enviado sozinho. Ao cancelar a aula de hoje, a tela oferece "Avisar alunos" com o modelo "Aula cancelada".

## Contexto

Em 08/12/2026 entrou "Cancelar turma" e a pergunta seguinte foi "e cancelar uma aula, vários dias seguidos, feriado?". Cada um desses casos mexe nas mesmas coisas (reserva, avulsa, pacote, chamada, pagamento por aula, frequência), e fazer um remendo por fluxo deixaria cada tela com uma versão da regra. O pedido do dono foi uma solução geral. O status "cancelada" já existia no contrato da aula (`ClassSessionStatus`), mas nada marcava uma aula assim, e o espaço só tinha horário por dia da semana.

## Escopo

### Etapa 1 (feita): "Sem aula" nos quatro alcances

- **Modelo:** `ScheduleException { kind: "no_class" | "keep_class", scope: "space" | "instructor" | "class" | "session", classGroupId?, instructorId?, sessionStart?, startDate, endDate, reason? }`, tabela `schedule_exceptions`. `keep_class` é o "Reativar aula" por cima de uma exceção mais larga; no máximo uma exceção de aula por aula.
- **Professor:** vale quem dá a aula de fato. Aula com substituto acontece.
- **Serviço:** `listScheduleExceptions`, `previewScheduleException`, `createScheduleException`, `removeScheduleException`, `restoreSession`. Período de até 1 ano. Recusa o que não muda nada ("Esta aula já está cancelada", "A turma não tem aula neste período", "O espaço já está fechado nessas datas"). Fechar um dia sem aula nenhuma é aceito (vale para turma criada depois). Reativar confere o conflito de quem dá a aula antes de gravar. Remover um feriado leva junto as aulas que tinham sido mantidas nele (um feriado posto depois na mesma data fecha todas).
- **Auditoria:** "cancelou a aula de 29/09/2026 às 15:00 da turma Judô", "fechou o espaço em...", "deixou a turma X sem aula de... a...", "deixou as aulas de Y sem acontecer...", "removeu o dia sem aula...", "reativou a aula...", com o que saiu junto (reservas, avulsas, chamada, aulas de pacote).
- **Tela:** uma gaveta só (`ScheduleExceptionDrawer`), aberta por três lugares:
  - a **aula** (menu ⋮ → "Cancelar aula"): para quem e quando já vêm decididos;
  - a **turma** (menu ⋮ → "Dias sem aula"): um dia ou um período; os dias sem aula por vir aparecem na tela da turma, com "Remover";
  - **Configurações > Horários** ("Dias sem aula"): lista de tudo que está por vir, "Adicionar" (espaço todo, uma turma ou um professor) e os próximos feriados para fechar com um toque.
- **Calendário:** lista e grade mostram a aula riscada com "Cancelada". O Painel já contava as canceladas do dia.

### Etapa 2 (feita em 19/12/2026): "Aula alterada"

Outro horário e/ou outra pessoa só naquela data. O app não tem sala, então a sala fica para quando houver cadastro de salas. Decisões do dono (19/12/2026), todas na recomendação:

- **Modelo:** exceção `kind: "changed"`, sempre `scope: "session"`, com o horário da grade em `sessionStart`, o novo em `changedStart`/`changedEnd` e a pessoa em `instructorId` (ausentes = como na grade). A alteração **não decide se a aula acontece**: a aula pode ter uma linha de situação (cancelada ou mantida) e uma de alteração (índices únicos separados, migração 132). Assim, cancelar e reativar não apagam a alteração, e um feriado posto depois cancela a aula alterada como qualquer outra.
- **A aula continua sendo a mesma:** o id segue o horário da grade. Chamada, reservas, avulsas e pacote não mudam. A leitura única (`calendarSessions`) devolve `start`/`end` e `instructorId` de fato; calendário, chamada, lembrete de chamada em aberto, pagamento por aula e conflito de quem dá a aula usam esses.
- **Só naquela data.** Mudar uma turma por um período e levar a aula para outro dia ficam para depois (outro dia é quase reposição, etapa 3).
- **Conflitos:** recusa o horário que bate com outra aula da mesma turma no dia e confere se quem dá a aula está livre no horário novo (também o titular, quando só o horário muda). Aula cancelada não se altera, a não ser que a troca a tire do alcance: professor ausente e outra pessoa assume, a aula acontece.
- **O substituto virou alteração:** "Trocar professor" deu lugar a "Alterar aula" (horário, quem dá a aula e motivo) e "Restaurar titular" a "Desfazer alteração". A migração 132 copia os substitutos de `class_session_overrides` para cá; a tabela antiga não é mais lida e fica parada até uma limpeza. Salvar com o horário da grade e o titular desfaz.
- **Na tela:** selo "Alterada" e "antes 19:00" na aula e no calendário (lista e grade), "Substitui {titular}" quando a pessoa mudou.
- **Aviso:** nada é enviado sozinho. "A aula de hoje mudou para 20:00" pede modelo novo aprovado na Meta (fica para depois, com os outros avisos com data).
- **Quem pode:** quem gerencia turmas (`classes:manage`). O professor vê a aula alterada e, se for o substituto, faz a chamada dela.
- **Auditoria:** "alterou a aula de 29/09/2026 às 15:00 da turma Judô: 15:00 para 18:00, com Ana" e "desfez a alteração da aula...".

### Etapa 3 (proposta, depende de decisão): "Aula extra"

Aula fora do horário semanal (reposição, aulão). Só entra quando o produto decidir ter reposição, porque muda o que a landing promete.

### Sobras feitas em 19/12/2026

- **Lembrete de feriado (tarefa):** feriado sugerido nos próximos 7 dias, com aula que ainda acontece, vira "feriado com aula marcada" no sino e no Painel ("Resolver no sistema"), só para quem gerencia turmas. Leva a Configurações > Horários para fechar o espaço na data ou manter; fechado, o lembrete some. O aviso aos alunos segue esperando o modelo com data (abaixo). Código: `holidaysOf` em `services/communication/remindersService.ts`; teste `reminders-holiday.test.ts`.
- **Feriados estaduais sugeridos:** com a UF do endereço da unidade, as sugestões e o lembrete incluem os feriados estaduais de data fixa (`STATE_HOLIDAYS` em `packages/core/src/schedule-exceptions.ts`). Dia que coincide com um nacional fica o nacional. Os municipais não entram (não há fonte confiável por cidade); seguem por "Adicionar".
- **Tabela antiga do substituto:** `class_session_overrides` saiu da leitura do espaço (coleção, tipo e contrato). A tabela segue no banco, parada, até uma migração de limpeza depois que a 132 rodar em produção.

### Fica para depois

- Aviso de aula cancelada em outra data, de feriado e de recesso: os modelos de hoje dizem "a aula de hoje" e "no feriado", sem a data. Precisam de variável de data (e nova aprovação na Meta no WhatsApp oficial).
- Apagar a tabela `class_session_overrides` (migração própria, depois de conferir em produção que a 132 copiou os substitutos).
- Feriados municipais sugeridos.

## Alternativas

- **Um remendo por fluxo** (cancelar aula numa tela, feriado em outra, ausência em outra): rejeitado pelo dono. Cada um repetiria a regra de reserva, avulsa, pacote e pagamento.
- **Gravar cada aula no banco** (uma linha por aula, com status): rejeitado. As aulas são calculadas do horário semanal; gravar todas pediria gerar, manter e corrigir milhares de linhas a cada mudança de horário. A exceção guarda só o que foge da regra.
- **Feriado como "horário de funcionamento por data"** (dentro do horário do espaço): rejeitado. O mesmo dado serve a turma e professor, e o horário do espaço não sabe de reserva nem de cobrança.
- **Fechar os feriados nacionais sozinho:** rejeitado. Muito espaço abre em feriado; o sistema sugere e a pessoa confirma.
- **Esconder a aula cancelada:** rejeitado. A aula que some gera a dúvida "cadê a aula de terça?"; riscada, com o motivo, ela se explica.
