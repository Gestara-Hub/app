# Modelo 3: Turmas e aulas — especificacao

> 🚀 **STATUS: ATIVO — NÚCLEO OPERACIONAL DO MVP**
> O Modelo 3 é a base do MVP ativo do GestaraHub, sendo validado no tatame com uma academia de Jiu-Jitsu.
> Ver especificações de extensibilidade, neutralidade e nicho em [14-mvp-academia-lutas.md](14-mvp-academia-lutas.md).
>
> Este documento descreve o Modelo 3 **como esta implementado** (revisado em 22/09/2026). Segue a "Regra de evolucao" ([02-modelos-operacionais.md](02-modelos-operacionais.md)) e o ADR de extensao ([../technical/01-extensao-modelos-operacionais.md](../technical/01-extensao-modelos-operacionais.md)): e um **modulo separado** (`apps/web/src/features/turmas`, service `turmasService`, rotas `/classes/*`), reusa a fundacao e **nao** genericiza o nucleo do Modelo 1. Um tenant e de um modelo so — um tenant de turmas (`model: "classes"`) **nao** tem a agenda 1:1 do Modelo 1.
>
> Mensalidades: a fonte de verdade e [15-regras-de-cobranca.md](15-regras-de-cobranca.md) (motor em [../technical/02-motor-de-cobranca.md](../technical/02-motor-de-cobranca.md)).

## Decisao

Um instrutor conduz turmas com varios alunos, em aulas (sessoes) recorrentes. O aluno entra na turma por **matricula** (roster fixo) ou participa de uma aula especifica como **avulso** (pago) ou **experimental** (cortesia). O produto controla presenca/frequencia, mensalidades por plano do aluno (registro/status) e lista de espera. Termos genericos: **Turma**, **Aluno**, **Modalidade** (sem vertical especifico).

## Escopo do 1o corte

Implementado:

- Turmas com grade semanal (`meetingSlots`) + **matricula** (roster).
- **Aulas** geradas na leitura a partir da grade (calendario coletivo).
- **Presenca/frequencia** por aula.
- **Planos e mensalidades** — plano no **aluno**, regra de cobranca da academia, registro e status (`pending/paid/overdue/canceled`), **sem gateway** (ver doc 15).
- **Aula avulsa** (gera cobranca avulsa) e **aula experimental** (sem cobranca) numa aula especifica.
- **Lista de espera** com promocao manual.
- **Instrutor substituto** por aula.
- Capacidade como **regra mole**: ao lotar, avisa e deixa matricular mesmo assim; alternativa = por na lista de espera.

**Reposicao de aula foi removida do escopo.** Nao existe entidade, tela nem regra de reposicao (falta -> reposicao); nao voltar sem nova decisao de produto (ver doc 15).

Fora deste corte (futuro): gateway/conciliacao de pagamento real, emissao fiscal, multi-unidade, graduacao/faixas, relatorios avancados, app do aluno, cancelar/mover uma aula especifica.

## Reuso e fronteiras (ADR 01)

Compartilhado — reusa como esta, sem genericizar:

- **Aluno = `Client`** (o rotulo "Aluno" e so camada de UI; o dado e o mesmo Cliente). O **plano e a assinatura ficam no aluno** (`Client.planId` e campos associados).
- **Instrutor = `Professional`** (com `modalityIds` = modalidades que leciona; obrigatorio ao menos uma no tenant de turmas).
- **Modalidade = `Category`** (ex.: Judo, Ingles A1, Ballet).
- Organizacao/Unidade (inclusive o horario de funcionamento da unidade), Usuarios/RBAC, sessao/auth, shell (nav/layout), camada de dados mock e Auditoria.

Novo (contratos em `packages/contracts/src/class.ts` e `billing.ts`): `ClassGroup`, `Enrollment`, `ClassSession` (gerada), `ClassSessionOverride`, `Attendance`, `ClassReservation`, `WaitlistEntry`, `Plan`, `Charge`.

`Appointment` / `Agenda` do Modelo 1 **nao** sao tocados. O motor de recorrencia do M1 **nao** e usado: as aulas sao derivadas direto de `meetingSlots`.

Divida conhecida: o modulo ainda tem nomes em portugues no codigo (`features/turmas`, `turmasService`, aliases `Plano`/`Cobranca`/`Reserva`); ver [14-mvp-academia-lutas.md](14-mvp-academia-lutas.md).

## Entidades (contrato atual)

Resumo dos contratos reais (campos de auditoria `createdAt`/`updatedAt` omitidos quando obvios).

```ts
// Turma — grupo recorrente conduzido por um instrutor.
interface ClassGroup {
  id: Id;
  organizationId: Id;
  unitId: Id;
  name: string;                  // "Jiu-Jitsu Adulto Noite"
  modalityId?: Id;               // = Category (obrigatorio no formulario)
  instructorId: Id;              // = Professional (titular)
  enrollmentType?: "fixed" | "dropin"; // @deprecated — toda turma e regular
  capacity: number;              // vagas (regra mole)
  planId?: Id;                   // LEGADO — o plano agora e do aluno
  allowDropin?: boolean;         // aceita avulsos nas aulas (ausente = true)
  sessionPriceCents?: number;    // valor da aula avulsa
  meetingSlots: { weekday: Weekday; start: TimeISO; end: TimeISO }[];
  startDate: DateISO;
  endDate?: DateISO;             // fim da turma; no formulario so no curso ("Termina em*")
  billingMode?: "membership" | "course" | "package" | "free"; // ausente = "membership" (14/10/2026)
  coursePriceCents?: number;     // curso: valor cheio (> 0)
  courseMaxInstallments?: number; // curso: "Parcelas até" (1 a 12)
  status: RecordStatus;          // active | inactive
}

// Matricula — vinculo Aluno <-> Turma. Sem plano (o plano e do aluno).
interface Enrollment {
  id: Id;
  classGroupId: Id;
  studentId: Id;                 // = Client
  status: "active" | "paused" | "canceled"; // "paused" existe no tipo, mas nada o usa
  enrolledAt: DateTimeISO;
  canceledAt?: DateTimeISO;
  cancellationReason?: string;
  course?: {                     // so matricula em curso (14/10/2026)
    priceCents: number; installments: number; firstDueDate: DateISO; installmentGroupId: Id;
  };
}

// Aula — NAO e armazenada: gerada na leitura a partir de meetingSlots.
interface ClassSession {
  id: Id;                        // "<classGroupId>~<YYYY-MM-DD>~<HH:mm>"
  classGroupId: Id;
  date: DateISO;
  start: TimeISO;
  end: TimeISO;
  instructorId: Id;              // titular ou substituto (override)
  status: "scheduled" | "done" | "canceled"; // derivado: data passada = done; "canceled" nao e produzido
}

// Troca de instrutor de UMA aula (unica coisa persistida por aula alem da presenca).
interface ClassSessionOverride {
  sessionId: Id;
  instructorId?: Id;
  reason?: string;
}

// Presenca — por (aula x aluno).
interface Attendance {
  id: Id;
  sessionId: Id;
  studentId: Id;
  status: "present" | "absent" | "justified";
  markedAt: DateTimeISO;
}

// Participacao numa aula especifica (avulso, experimental ou pelo pacote).
interface ClassReservation {
  id: Id;
  classGroupId: Id;
  sessionId: Id;
  studentId: Id;
  kind?: "dropin" | "trial" | "package"; // ausente = dropin; package (14/10/2026) sem cobranca
  chargeId?: Id;                 // cobranca avulsa (so dropin com valor > 0)
  status: "reserved" | "canceled";
  reservedAt: DateTimeISO;
}

// Lista de espera de uma turma.
interface WaitlistEntry {
  id: Id;
  classGroupId: Id;
  studentId: Id;
  position: number;
  status: "waiting" | "promoted" | "canceled";
  createdAt: DateTimeISO;
}

// Plano (catalogo).
interface Plan {
  id: Id;
  organizationId: Id;
  name: string;
  priceCents: number;            // > 0 (bolsa integral = desconto de 100% no aluno)
  period: "monthly" | "biweekly" | "weekly";
  status: RecordStatus;
}

// Cobranca — mensalidade ou aula avulsa (registro/status; sem gateway).
interface Charge {
  id: Id;
  organizationId: Id;
  unitId?: Id;
  studentId: Id;
  kind: "membership" | "dropin";
  planId?: Id;                   // membership
  classGroupId?: Id;
  competence?: string;           // "YYYY-MM" do vencimento
  periodStart?: DateISO;         // periodo de uso pago (membership)
  periodEnd?: DateISO;
  sessionId?: Id;                // dropin
  dueDate: DateISO;
  amountCents: number;
  status: "pending" | "paid" | "overdue" | "canceled"; // overdue derivado na leitura
  paidAt?: DateTimeISO;
  method?: "cash" | "pix" | "card" | "other";
  cycleIndex?: number;
  cycleTotal?: number;
  isProrated?: boolean;
  proratedDays?: number;
  notes?: string;
}
```

Campos do **aluno** (`Client`) que pertencem ao Modelo 3: `planId`, `planStartDate`, `billingStrategy` (`prorated | full_cycle`), `cyclePaymentTiming` (`prepaid | postpaid`), `dueDay`, `discount` (`{ type: "percentage" | "fixed"; value; reason? }`) e `membershipStatus` (`active | paused | canceled`).

Read-models: `ClassGroupView` (`modalityName`, `instructorName`, `planName`, `enrolledCount`, `availableSpots`), `EnrollmentView` (nome, status do aluno e frequencia: `presentCount`, `absentCount`, `attendanceRate`), `ClassSessionView` (turma, modalidade, instrutor efetivo, titular, `isSubstitute`, `substitutionReason`), `ClassSessionDetail` (+ `capacity`, `availableSpots`, `allowDropin`, `sessionPriceCents` e `roster: SessionRosterEntry[]` com `kind: "enrolled" | "dropin" | "trial" | "package"`, `attendance` e, de quem paga com pacote, `packageRemaining`/`packageTotal`/`packageLastLesson`/`noPackage`; e `packageCandidates`, os alunos fora da aula com pacote válido para ela), `ChargeView` (`studentName`, `planName`, `planPeriod`, `className`).

## Regras de negocio

**Turma e aulas**
- As aulas sao **geradas na leitura** (`turmasService.listSessions`) para cada dia do intervalo pedido em que a turma ativa tem encontro, respeitando `startDate` e `endDate`. Nao ha materializacao nem janela rolante.
- O id da aula e deterministico (`<classGroupId>~<data>~<HH:mm>`), e so a presenca, as reservas e a troca de instrutor se ancoram nele.
- Status da aula e derivado da data: antes de hoje = `done`; hoje ou depois = `scheduled`. **Nao existe cancelar nem mover uma aula especifica** (ainda nao implementado).
- **Instrutor substituto**: `ClassSessionOverride` troca o instrutor so daquela aula, com motivo opcional; restaurar o titular remove o override.
- **Encontros validados contra o horario de funcionamento da unidade** (quando configurado): encontro fora do expediente, em dia fechado ou sem turno e recusado ao salvar a turma. Salvar um horario de funcionamento que deixa aulas de fora pede confirmacao ("Há aulas fora do novo horário") e as aulas continuam no calendario ate a turma ser ajustada.
- **Conflito de instrutor**: o mesmo instrutor nao pode ter duas turmas ativas com encontros sobrepostos no mesmo dia da semana.
- **Inativar/reativar turma** (soft delete, com confirmacao e Auditoria). Turma inativa nao gera aulas no calendario (inclusive as passadas deixam de ser listadas); matriculas e presencas ficam gravadas.

**Capacidade (regra mole)**
- `availableSpots = capacity - matriculas ativas` (na turma); na aula, `capacity - tamanho do roster`.
- Ao matricular numa turma lotada: o dialogo avisa ("A turma atingiu a capacidade...") e oferece **"Pôr na lista de espera"** ou **"Matricular mesmo assim (N)"**. O service devolve `CLASS_FULL` ("Turma lotada (N vagas).") se chamado sem `allowOverCapacity`.
- Ao liberar vaga, **nao ha aviso** automatico ("vaga aberta") — ainda nao implementado. A promocao da lista de espera e **manual** e pode exceder a capacidade.
- A reserva de aula avulsa/experimental **nao valida capacidade** no service; a UI so esconde o botao quando a turma nao aceita avulsos e a aula esta lotada.

**Matricula**
- Aluno = `Client`. Nao pode haver matricula ativa duplicada ("Aluno já matriculado nesta turma.").
- **Conflito de horario do aluno**: matricula recusada se ele ja tem matricula ativa em outra turma ativa com encontro sobreposto (`CLASS_SCHEDULE_CONFLICT`).
- Cancelar matricula (com confirmacao) mantem o registro (`canceled`, `canceledAt`, motivo) e libera vaga. **A mensalidade nao muda**: ela depende do plano do aluno, nao da matricula.
- **Nao existe pausar matricula.** Pausa e da assinatura do aluno (`Client.membershipStatus = "paused"`), que para de gerar cobranca.

**Aula avulsa e experimental**
- Adicionadas numa aula especifica ("Adicionar aluno nesta aula"). Aluno matriculado na turma nao pode reservar ("Aluno já está matriculado nesta turma."); reserva duplicada e recusada.
- **Avulsa** (`kind: "dropin"`): se o valor (`sessionPriceCents`) for maior que zero, cria `Charge` `kind: "dropin"` com vencimento na data da aula e `unitId` da turma, e guarda `chargeId`.
- **Experimental** (`kind: "trial"`): nao gera cobranca.
- Remover da aula cancela a reserva e a cobranca avulsa ainda nao paga.

**Aluno experimental e conversão (09/11/2026)**
- **Cadastro rápido na aula:** em "Adicionar aluno nesta aula", "Cadastrar aluno novo" abre uma gaveta por cima só com Nome (obrigatório), Telefone e Nascimento (opcionais). O aluno fica salvo em Alunos e já selecionado como experimental. **Telefone passou a ser opcional em todo aluno** (migração 90); sem ele não há WhatsApp e a ficha mostra "Falta telefone · Completar cadastro".
- **Quantas experimentais:** sem limite, a critério do usuário (segunda, quarta, qualquer dia). Nada é gravado no aluno: a situação sai dos dados (`@gestarahub/core/trials`).
- **Experimental** = aluno cuja primeira participação foi uma reserva `trial`, sem matrícula, plano ou pacote antes dela. Quem já era aluno e experimenta outra turma não conta.
- **Convertido** = depois da primeira experimental ganhou **matrícula em turma, plano de mensalidade ou pacote de aulas**; a primeira dessas é a conversão. **Aula avulsa não converte.**
- **Onde aparece:** selo "Experimental" na lista de Alunos (só quem não voltou) e filtro "Experimentais" / "Viraram alunos" (`?trial=trial` abre filtrado); aviso no topo da ficha ("Fez aula experimental", com Matricular e Chamar de volta); lembrete "experimentais sem voltar" no Painel e no sino depois de 7 dias (`TRIAL_FOLLOW_UP_DAYS`), com o modelo manual "Chamar de volta (experimental)" (`trial_follow_up`); relatório **Aulas experimentais** (Pro): quem experimentou no mês, quantos viraram alunos, por matrícula/plano/pacote, tempo médio, e a lista de quem falta chamar.
- Código: `services/clients/clientTrials.ts`, `services/reports/trialConversionReport.ts`, `features/clients/components/quick-client-drawer.tsx` e `trial-badge.tsx`. Testes: `packages/core/test/trials.test.ts`, `services/__tests__/reports-trials.test.ts`, `services/clients/__tests__/trials.db.test.ts`.

**Presenca / frequencia**
- Chamada por aula, para o roster da data: matriculados **vigentes naquela data** (matriculados ate o dia e nao cancelados antes dele), quem ja tem presenca marcada na aula e as reservas ativas.
- Status: `present` ("Presente"), `absent` ("Faltou"), `justified` ("Justificada"). Um clique, sem confirmacao.
- **Chamada bloqueada em aula futura** ("A chamada só pode ser feita no dia da aula ou depois.").
- Frequencia do aluno na turma = `present / (present + absent)` sobre **todas as presencas ja marcadas** dele naquela turma (sem recorte de periodo). `justified` nao penaliza.
- Frequencia e **informativa**: badge no detalhe da turma, com destaque quando `< 75%`. **Nao bloqueia** nada.

**Mensalidade e cobranca**
- Resumo: o plano e do **aluno**; a academia define a regra padrao (antecipado ou depois do uso; proporcional ou ciclo cheio; dia de vencimento 1 a 28), herdada e personalizavel no aluno; a 1a cobranca nasce no cadastro; as da competencia sao geradas automaticamente na leitura (mes atual e mes consultado ja chegado), de forma idempotente; atrasado e derivado na leitura; pagar exige forma de pagamento; aluno pausado, cancelado ou inativo nao gera cobranca. **Detalhes e matriz de exemplos em [15-regras-de-cobranca.md](15-regras-de-cobranca.md)** (antes: "cobranca cheia, sem pro-rata" — substituido).
- Aula avulsa: cobranca `dropin` por aula, como acima.
- Retrocompatibilidade: aluno sem plano proprio matriculado em turma com `planId` legado ainda e cobrado pela regra da academia.

**Auditoria**
- Entram: criar/editar/inativar/reativar turma, matricular, cancelar matricula, reservar/remover da aula e todas as operacoes financeiras.
- Ainda nao entram: presenca, lista de espera (entrar, promover, remover) e troca de instrutor.

**RBAC**
- Permissoes: `classes:view`, `classes:manage`, `enrollment:manage`, `attendance:mark`, `billing:view`, `billing:manage` (ver [06-perfis-permissoes.md](06-perfis-permissoes.md)).
- **Ainda nao implementado:** escopo do instrutor "ve so as proprias turmas". Quem tem `classes:view` ve todas as turmas e aulas.

## Fluxos principais

1. **Criar turma** — nome, modalidade, instrutor, capacidade, data de inicio, encontros (dias/horarios) e, opcionalmente, permitir avulsos + valor da aula avulsa. Nao ha plano na turma.
2. **Matricular alunos** — selecao multipla; se lotada, "Pôr na lista de espera" ou "Matricular mesmo assim (N)".
3. **Adicionar avulso/experimental numa aula** — avulso gera cobranca avulsa; experimental e cortesia.
4. **Trocar instrutor de uma aula** — substituto com motivo opcional; restaurar titular.
5. **Fazer a chamada** — tocar em quem veio e "Salvar" ou "Concluir chamada" (quem não foi marcado vira falta); falta e justificada também pelo menu ⋮ do aluno. No dia da aula ou depois.
6. **Promover da lista de espera** — manual, com confirmacao.
7. **Mensalidades** — cadastrar aluno com plano (1a cobranca), gerar competencia, registrar pagamento, desfazer/cancelar/reabrir, resetar competencia. Ver doc 15 e [09-fluxos-principais.md](09-fluxos-principais.md) (Fluxos 12 a 16).
8. **Cancelar matricula** — com confirmacao; libera vaga; nao mexe na mensalidade.
9. **Pausar assinatura** — no cadastro do aluno (`membershipStatus`), nao na matricula.

## Telas

- **Turmas** (`/classes`) — lista com busca e filtro de status; Nova/Editar turma; inativar/reativar.
- **Detalhe da turma** (`/classes/[id]`) — uma linha de informacao, atalho para a aula de hoje ou a proxima, lista de alunos com alertas; abas so quando ha lista de espera ou avaliacoes; matricular, cancelar matricula (uma ou em lote), promover/remover da espera. Ver "Telas de turma e de aula (18/10/2026)".
- **Calendario** (`/classes/calendar`) — aulas da semana (grade ou lista), filtros de modalidade e instrutor; clique abre a aula.
- **Detalhe da aula** (`/classes/sessions/[sessionId]`) — chamada por toque e "Concluir chamada"; adicionar avulso/experimental, trocar instrutor e abrir a turma no menu ⋮ do cabeçalho; remover da aula no ⋮ do aluno.
- **Modalidades**, **Planos** (CRUD simples) e **Mensalidades** (lista por competencia, totais, gerar, pagar, desfazer, cancelar, reabrir, resetar).
- **Alunos** — o cadastro de Cliente com a secao de plano e assinatura.
- **Ainda nao implementado:** perfil do aluno com turmas, frequencia e mensalidades num so lugar; a lista de espera so existe dentro do detalhe da turma.

## Estados e mensagens (resumo)

| Entidade | Estados |
| --- | --- |
| Turma | active, inactive |
| Matricula | active, canceled (`paused` no tipo, sem uso) |
| Aula | scheduled, done (derivados da data) |
| Reserva | reserved, canceled |
| Presenca | present, absent, justified |
| Cobranca | pending, paid, overdue (derivado), canceled |
| Assinatura do aluno | active, paused, canceled |
| Lista de espera | waiting, promoted, canceled |

Mensagens-chave (texto real): "Turma lotada (N vagas)."; "Matricular mesmo assim (N)" / "Pôr na lista de espera"; "Aluno já matriculado nesta turma."; "[Aluno] já possui aula [Dia] (HH:mm-HH:mm) na turma "[Turma]"."; "[Instrutor] já tem aula [Dia] HH:mm-HH:mm em "[Turma]"."; "A chamada só pode ser feita no dia da aula ou depois."; "Informe um valor maior que zero.". Lista completa, com confirmacoes, em [10-estados-e-mensagens.md](10-estados-e-mensagens.md).

## Premissas assumidas (confirmar)

- **1 instrutor titular por turma**, com substituto por aula (nao multi-instrutor por turma).
- **Aluno = Client** e **Instrutor = Professional** reusados; "Aluno/Instrutor" e rotulo de UI.
- **Modalidade = Category** reusada.
- **Aulas derivadas da grade**, nao armazenadas.
- **Financeiro = registro/status** (sem pagamento real), como todo o mock.
- **Um modelo por tenant**: este tenant nao expoe a agenda 1:1 do M1.

## Decisoes do 1o corte

Fechadas:

- **Plano no aluno**, nao na turma (`ClassGroup.planId` e legado).
- **Cobranca:** regra da academia com antecipado/depois do uso e proporcional/ciclo cheio — ver doc 15 (antes: cobranca cheia, sem pro-rata).
- **Avulso pago e experimental:** avulso = cobranca `dropin` por aula; experimental sem cobranca.
- **Lista de espera:** promocao **manual**; sem automacao.
- **Frequencia:** **informativa** (% + destaque `<75%`); **sem bloqueio**.
- **Aulas:** geradas na leitura a partir da grade (antes: materializacao por janela rolante de ~8 semanas).
- **Reposicao:** removida do escopo (antes: prazo de 30 dias, neutralizava a falta).

Fora deste corte (revisitar depois): cancelar/mover aula, aviso de vaga aberta, promocao automatica, escopo do instrutor, perfil do aluno, frequencia por periodo, enforcement de frequencia minima, gateway de pagamento.

---

## Atualizações de 23/09/2026 (auditoria de bugs e UX da academia)

Estas regras já estão implementadas e prevalecem sobre o texto acima quando houver diferença.

- **Aula concluída:** a aula fica "Concluída" quando o horário de **fim** passa, inclusive a de hoje (antes só aulas de dias anteriores).
- **Avulso e experimental:**
  - a experimental é sempre permitida;
  - o avulso só é oferecido (e aceito pelo service) quando a turma permite avulso. Ausente = permite, igual no formulário e no service;
  - com avulso ligado, o valor da aula avulsa é obrigatório (> R$ 0). Avulso de R$ 0 não gera cobrança, e a mensagem não diz "cobrança gerada";
  - avulso e experimental **podem entrar em aula lotada** (decisão do produto: o professor pode aceitar). A ocupação passa da capacidade e isso aparece na aula e no calendário.
- **Ocupação:** o calendário e a aula contam do mesmo jeito: matrículas vigentes + avulsos + experimentais da data.
- **Lista de espera:** as posições são sempre 1..n (renumeradas ao promover ou remover). Promover exige que o aluno ainda esteja esperando, ativo, sem matrícula ativa na turma e sem conflito de horário; clicar duas vezes não cria duas matrículas.
- **Conflito do instrutor:** o mesmo instrutor não dá aula em duas turmas ativas no mesmo dia com horário sobreposto (horários que só se encostam não conflitam). A regra vale ao criar, editar e **reativar** a turma e ao **escalar substituto** (considerando as turmas e as outras substituições dele naquela data). O formulário avisa ao vivo, no bloco de horário. Implementação única em `@gestarahub/core/scheduling` (`findInstructorConflicts`).
- **Blocos de horário da turma:** ao marcar ou desmarcar dias, um horário que saiu do expediente de algum dia marcado é reajustado (mantendo a duração) para um início que sirva a todos; se nenhum servir, o alerta continua.
- **Datas:** matrícula e cancelamento são comparados pela data **local** (uma matrícula às 22h conta na aula daquele dia).
- **Calendário:** semana, visão, modalidade e instrutor ficam na URL. No celular, sem escolha na URL, abre em Lista.
- **Cancelamento em lote de matrículas:** cancela exatamente os selecionados, com ou sem busca ativa.

---

## Evolução do aluno: Graduação e Registros de aula (12/10/2026)

O antigo modal único "Evolução e graduação" virou **dois modais**, porque graduar é raro e registrar é toda aula. Sugestão validada com um professor de Jiu-Jitsu que testa o sistema.

- **Graduação** (título "Graduação" nas lutas; nas outras áreas, o nome dos níveis: "Níveis", "Módulos"...): a **Jornada**, a trilha inteira em pé.
  - Níveis já conquistados com data e quem graduou; os de antes do sistema aparecem como "Antes do sistema" ou "Veio de {academia}".
  - O nível atual em destaque: graus como bolinhas (passe o mouse para ver a data), progresso pelo critério da modalidade (aulas, tempo ou os dois), próximo passo, selo "Apto" e o botão **Graduar** (o painel de graduação já aprovado).
  - Os próximos níveis apagados, sem texto de idade. Níveis de outra idade que o aluno nunca teve não aparecem (adulto não vê faixas infantis).
  - As bolinhas de grau não recebem foco (o modal abria a dica sozinho); a data aparece ao passar o mouse ("1º grau hoje", "2º grau em 28 jan") e vai em texto para leitor de tela.
  - "Ajustar ponto de partida" no fim, discreto (usado uma vez por aluno).
  - Graduar e Ponto de partida trocam o conteúdo do próprio modal no padrão dos outros: título no cabeçalho ("Registrar graduação", "Ponto de partida"), corpo que rola e rodapé fixo com "Cancelar" (volta para a trilha) e a ação. Sem caixa ou fundo próprio.
- **Registros de aula** (a **Linha do tempo**):
  - **Metas** no topo, como selos com o avanço ("Raspagem 18/30"). Clicar no selo: marcar como feita, reabrir ou remover. "+ Nova meta" pede o nome (com sugestões aprendidas) e a quantidade opcional.
  - **Pontos fortes** em uma linha, com sugestões aprendidas.
  - **Caixa de registro**: tom (Evolução, Ajustar, Observação), anotação e, em "+ Metas e próxima aula", o avanço das metas (+1, +5 ou "feita") e o campo "Para a próxima aula".
  - **Linha do tempo** com os registros, do mais novo ao mais antigo (10 por vez), mostrando turma, autor, anotação da turma, metas avançadas e o lembrete.
- **Metas substituem "Pontos a melhorar".** Meta sem quantidade funciona como um foco que o professor marca como feito. Os pontos a melhorar já salvos viraram metas sem quantidade (migração v29).
- **Lembrete "Para hoje":** o "Para a próxima aula" do registro mais recente **anterior** à data da aula aparece na chamada, abaixo do aluno, e no topo da caixa de registro.
- **Registrar a aula (turma inteira):** com a chamada concluída, presentes e trilha na modalidade, a barra de baixo da chamada mostra "Registrar a aula", que abre a lista dos presentes.
  - Um toque no tom de quem se destacou e anotação só para quem precisar.
  - A "Anotação da turma" entra no registro de **todos** os presentes.
  - Cada marcação vira um registro na ficha do aluno, já com aula, data e turma.
  - É um atalho a mais; o registro individual continua no modal do aluno.
- **Entradas:**
  - Alunos: clicar na linha abre Registros de aula; o selo da faixa abre Graduação; o menu ⋮ tem os dois. Aluno sem faixa mostra "Definir faixa".
  - Turma e chamada: menu ⋮ do aluno com os dois (na chamada, "Registrar aula", já com a aula escolhida). Na turma, tocar no aluno abre a ficha; na chamada, marca a presença.
- **Autor do registro:** quem está logado (carimbado pelo service, nunca enviado pela tela).
- **Graduação em grupo e troca de turma (decidido 13/11/2026, falta implementar):** "Apto" com notas, "Mudar de turma" sem cancelar a matrícula, "Graduar vários" na turma e evento de graduação; ver [product/30](30-graduacao-em-grupo-e-troca-de-turma.md).
- Código: `StudentGraduationDialog`, `StudentRecordsDialog`, `ClassRecordsDialog`; service `clientsService.addClassRecord`, `addClassRecords`, `updateStrengths`, `addGoal`, `setGoalCompleted`, `removeGoal`; contrato `StudentGoal`, `CreateStudentClassRecord`, `CreateClassRecordsBatch`.

---

## Formas de cobrança da turma (14/10/2026)

Fase B do [plano de novas formas de cobrança](20-plano-novas-formas-de-cobranca.md); regras completas em [15-regras-de-cobranca.md](15-regras-de-cobranca.md), seção "Curso fechado".

| Forma (`billingMode`) | Tela | Quem paga o quê |
| --- | --- | --- |
| `membership` (padrão; ausente = este) | "Mensalidade" | Cada aluno paga pelo próprio plano, como antes. Única forma que ainda usa o `planId` legado da turma. |
| `course` | "Curso com valor fechado" | `Valor do curso*`, `Parcelas até` (à vista a 12x) e `Termina em*`. A matrícula pergunta valor (editável), parcelas e 1º vencimento e gera as parcelas (`Charge` `course`). |
| `package` (14/10/2026, fase C) | "Pacote de aulas" | Cada aula dada usa uma aula do pacote do aluno matriculado (presença gasta; falta conforme o pacote; justificada nunca). Sem plano nem valor na turma; nunca gera mensalidade. Avulso pago e experimental continuam. |
| `free` | "Sem cobrança" | A turma não gera cobrança nem aceita avulso pago (experimental continua). |

- A área do espaço sugere a forma na nova turma: gastronomia, artes e artesanato e beleza e cursos livres sugerem curso; as demais, mensalidade.
- **Detalhe da turma:** resumo "Curso · R$ 800,00 em até 4x · termina 30/11" (ou "Sem cobrança"); matriculados de curso terminado com o selo **"Concluído"** (derivado: curso com fim no passado e matrícula ativa); curso terminado não mostra "Matricular alunos".
- **Lista de turmas:** selos **"Curso"** e **"Encerrado"** (qualquer turma com fim no passado). As encerradas continuam visíveis no filtro padrão (ativas) e vão para o fim da lista.
- **Cancelar matrícula em curso** muda a regra antiga ("a mensalidade não muda"): as parcelas pagas ficam, as futuras são canceladas e as vencidas continuam. Na mensalidade, nada muda.
- **Lista de espera de curso:** "Promover" abre "Matricular da lista de espera" com o pagamento do curso. Promover passa a entrar na Auditoria como matrícula (vale para toda turma).

### Cobrança travada, inativar e duplicar (25/11/2026)

Antes, mudar o valor do curso depois de matricular deixava as parcelas no valor antigo sem ninguém perceber, e inativar a turma deixava matrículas e cobranças em aberto numa turma parada.

- **Cobrança travada com matrícula ativa** (27/11/2026; até então travava na 1ª matrícula, mesmo cancelada): forma de cobrança, plano da turma, valor e parcelas do curso e, no curso, as datas de início e fim. Nome, instrutor, horários, vagas, modalidade e aula avulsa seguem editáveis. No formulário, os campos ficam desabilitados com o aviso "Já há alunos matriculados. Para mudar a cobrança, duplique a turma." e o botão **Duplicar turma**. O servidor também recusa (`lockedBillingChanges` em `classValidation.ts`; `billingLocks` em `classViews.ts`; `ClassGroupView.billingLocked`).
- **Sem aluno ativo, a cobrança libera** (27/11/2026, decidido com o dono): mudar não afeta ninguém. As cobranças já geradas guardam o próprio valor, as aulas passadas e as chamadas ficam como estão (as aulas saem dos horários e datas da turma; o horário antigo segue guardado em `scheduleHistory`), e o pacote já gasto continua gasto.
- **Datas do curso** seguem travadas depois que o curso começou com alunos (`ClassGroupView.courseDatesLocked`): mudar o início ou o fim tiraria do período as aulas que já tiveram chamada. Aviso: "O curso já teve aulas. Para uma nova turma, duplique." Curso que ainda não começou libera as datas também.
- **Inativar com alunos ativos é bloqueado** (decisão do dono: bloquear de vez), com ou sem aulas dadas. O caminho é mudar os alunos de turma ou **Cancelar turma** (08/12/2026, abaixo): na lista, a turma com alunos ativos mostra "Cancelar turma" no lugar de "Inativar". O servidor segue recusando o inativar direto: "A turma já teve N aulas e tem M alunos ativos. Mude os alunos de turma ou cancele a turma." Curso que já terminou inativa livre (os alunos fizeram o curso). Sem alunos ativos, inativa como antes.
- **Duplicar turma** (menu ⋮ da lista e do detalhe, ativa ou inativa): abre "Nova turma" preenchida com nome "(cópia)", modalidade, instrutor, horários, vagas, forma de cobrança, valor, parcelas e aula avulsa. Não copia alunos, aulas, chamadas nem cobranças; data de início nova e fim do curso em branco. É o caminho para "mudar o valor": nova turma com o valor novo.
- "Cancelar turma" saiu em 08/12/2026 e a devolução por aluno ao cancelar a matrícula, em 27/11/2026 (as duas abaixo).

### Cancelar matrícula: plano e cobranças (27/11/2026, decidido com o dono)

Antes, cancelar a matrícula numa turma de mensalidade não mexia em nada: a mensalidade é do **plano do aluno**, não da turma (um plano pode cobrir várias turmas), e o aluno sem nenhuma turma seguia cobrado todo mês. Pago, nada era tratado.

- **Gaveta "Cancelar matrícula"** (um aluno pelo menu ⋮ ou vários pela seleção), para quem cuida das cobranças (`billing:manage`). As perguntas aparecem só quando se aplicam e **nenhuma vem marcada**: cada uma é obrigatória, com o erro embaixo dela em vermelho e o foco na primeira sem resposta (padrão de doc 07 §2.10).
  1. **"E o plano {nome}?"**, só quando o aluno não fica em nenhuma outra turma ativa e o plano está ativo: **Encerrar o plano** (para de gerar mensalidades; é o cancelamento da assinatura, `membershipStatus: "canceled"`) ou **Manter o plano** (continua cobrando, mesmo sem turma). Se o aluno segue em outra turma, a gaveta só avisa: "O plano continua: segue em {turma}."
  2. **Cobranças futuras** (curso: vencem depois de hoje; plano encerrado: período que ainda não começou): **Cancelar** ou **Manter**.
  3. **Cobranças vencidas ou em uso** (curso: vencem até hoje; plano encerrado: período já começou): **Cancelar** ou **Manter como dívida**. Plano "depois do uso": a mensalidade do período em uso é gerada ao encerrar e entra aqui.
  4. **Já pago** e ainda não usado (curso que não terminou; plano encerrado: mensalidade do período em uso ou futuro): **Manter, sem estorno** ou **Estornar**. O estorno abre em seguida, um pagamento por vez, na janela do estorno (doc 15 "Estorno de pagamento"): saldo, custo do Pix e "E a cobrança?" ficam lá.
- As cobranças do plano só entram nas perguntas 2 a 4 com o plano encerrado. Cobrança avulsa e de outros planos não mudam.
- Cobrança cancelada aqui sai como **"Encerrado"** pelo sistema, com o motivo "Matrícula cancelada" (sem reverter, como antes), e o Pix ou link em aberto dela também.
- Vários alunos: as respostas valem para todos; o plano é perguntado se algum deles não fica em outra turma (só o desses muda).
- Quem cancela matrícula sem cuidar das cobranças vê o aviso de antes e o dinheiro não muda (no curso, as futuras saem pela regra antiga). O servidor recusa escolhas de quem não tem `billing:manage`.
- **Auditoria:** "cancelou a matrícula de Pedro na turma Judô (encerrou o plano e cancelou 2 cobranças)".
- Código: `previewCancelEnrollments` e `cancelEnrollment(id, motivo, escolhas)` em `enrollmentsService.ts`, regra em `services/classes/enrollmentCancellation.ts`, perguntas em `cancelEnrollmentQuestions` (`@gestarahub/core/billing`), gaveta `cancel-enrollment-drawer.tsx`.

### Cancelar turma (08/12/2026, decidido com o dono)

Antes, tirar do ar uma turma com alunos pedia três passos: "Selecionar alunos", "Cancelar matrícula" em lote e, depois, "Inativar". A decisão de 25/11/2026 previa a ação só para a turma que não começou e cancelava sozinha as cobranças em aberto.

- **Decisão:** "Cancelar turma" vale para **qualquer turma ativa com alunos** (em andamento ou não), menos o curso que já terminou (esse só inativa). Por quê: a gaveta "Cancelar matrícula" já pergunta o plano, as cobranças e o estorno de cada aluno, então nada é cancelado sem resposta e o limite "que não começou" deixou de ser necessário.
- **Onde:** menu ⋮ da turma (lista e tela da turma), em vermelho, para quem gere turmas (`classes:manage`). Na lista, entra no lugar de "Inativar" enquanto houver alunos ativos.
- **Gaveta:** a mesma de "Cancelar matrícula", com o título "Cancelar turma", a lista dos alunos e as mesmas perguntas (plano de quem não fica em outra turma, cobranças futuras, vencidas ou em uso e o que já foi pago), sem nada marcado. As respostas valem para todos. Em turma que não é curso, lembra: "Quer manter os alunos? Use "Mudar de turma" antes de cancelar."
- **O que grava, numa operação só (tudo ou nada):** confere as respostas de todos antes de mexer no primeiro; encerra as matrículas ativas com o motivo "Turma cancelada"; aplica as escolhas (cobrança cancelada sai como "Encerrado" pelo sistema, motivo "Turma cancelada", com o Pix ou link em aberto); tira quem estava na lista de espera; cancela as reservas futuras (e a avulsa em aberto delas); inativa a turma.
- **Estorno:** escolhido "Estornar", a janela do estorno abre em seguida, um pagamento por vez (doc 15 "Estorno de pagamento").
- **Depois:** a turma fica **inativa**, com o histórico de aulas e chamadas. Não há situação "Cancelada" (obrigaria a revisar cada conta que lê ativa ou inativa); "Reativar" traz a turma de volta sem os alunos.
- Quem não cuida das cobranças (`billing:manage`) cancela sem as perguntas: no curso, as parcelas futuras saem (regra antiga); o resto não muda.
- **Auditoria:** uma linha só, "cancelou a turma Judô (encerrou 8 matrículas, encerrou 3 planos e cancelou 5 cobranças)".
- **Alternativas rejeitadas:** só a turma que não começou (deixava a turma em andamento nos três passos); liberar o "Inativar" com alunos (as matrículas e as cobranças voltariam a ficar abertas numa turma parada).
- Código: `classGroupsService.cancelClass(id, escolhas)` (`services/classes/classGroupsService.ts`), conferência em `assertCancelChoices` (`enrollmentCancellation.ts`), gaveta `cancel-class-drawer.tsx` sobre `CancelEnrollmentForm`, hook `useCancelClass`, contrato `CancelClassResult`. Testes: `services/__tests__/class-cancel.test.ts`.

## Pacote de aulas na turma e na aula (14/10/2026)

Fase C do [plano de novas formas de cobrança](20-plano-novas-formas-de-cobranca.md); regras completas em [15-regras-de-cobranca.md](15-regras-de-cobranca.md), seção "Pacote de aulas".

- **Turma "Pacote de aulas"** (`billingMode: "package"`): o formulário mostra a dica "Cada aula dada usa uma aula do pacote do aluno."; a lista de turmas mostra o selo **"Pacote"** e o detalhe, "Pacote de aulas". O matriculado gasta uma aula do pacote a cada chamada.
- **Vínculo "package" na aula:** "Adicionar aluno nesta aula" oferece **"Pacote"** ("Usa 1 aula do pacote") quando há aluno ativo com pacote válido para a modalidade e a data; a lista mostra só esses alunos, com o saldo. Escolher um deles com "Aula avulsa" marcado troca para "Pacote". Vale em qualquer turma da modalidade, mesmo sem avulso (como o avulso, sem checar lotação), e não gera cobrança. O serviço recusa sem pacote válido: "Ana não tem pacote com aulas para esta modalidade.". Remover da aula devolve a aula, se já tinha gastado.
- **Chamada:** saldo em texto em quem paga com pacote: "7 de 10 aulas" (restam 7 de 10), **"Última aula do pacote"** e **"Sem pacote"** (âmbar, sem pacote válido com saldo; a presença é marcada e nada é gasto). Na turma, os mesmos avisos aparecem na linha do aluno. Avulso e experimental numa turma de pacote não gastam o pacote.
- **Desmarcar presença:** "Desmarcar" no menu ⋮ do aluno (ou tocar de novo no presente enquanto a chamada está aberta) volta a "sem marcação" e devolve a aula do pacote, se tinha gastado (`turmasService.clearAttendance`). Vale para qualquer turma.

## Telas de turma e de aula (18/10/2026)

Menos informação por vez: na tela fica o que se usa toda vez; o resto vai para o menu ⋮ do cabeçalho (`PageActionsMenu`) ou do aluno.

**Aula (chamada)**
- Cabeçalho: "Hoje, 08:00 · Profissional 1" (outro dia: "Segunda-feira, 20 de outubro, 08:00"). Substituto: "(substituto)" e a linha "Substitui {titular} · {motivo}". Menu ⋮: "Adicionar aluno nesta aula" (sem ninguém para adicionar, avisa "Todos os alunos ativos já estão nesta aula."), "Trocar instrutor" / "Alterar substituto", "Restaurar titular" e "Abrir a turma".
- **Chamada por toque:** a linha do aluno é o botão. Toque marca presente (círculo verde). Com alguém ainda sem marcação, tocar no presente desmarca; com todos marcados, vira falta. Falta e justificada voltam a presente no toque. No ⋮ do aluno: "Marcar falta", "Justificar falta", "Desmarcar", "Registrar aula", nível, "Notas", "Abrir ficha" e, para avulso, experimental e pacote, "Remover da aula".
- **Concluir chamada:** barra fixa embaixo com "{N} de {total} presentes" (mais "· não salva" com toques pendentes), "Todos vieram" (enquanto ninguém foi marcado presente), "Salvar" (com toques pendentes) e "Concluir chamada", que salva os toques e marca **falta** em quem não foi marcado ("Chamada concluída. 2 faltas marcadas."). Essas faltas contam nas faltas seguidas ("Sentimos sua falta"). Concluída, a barra mostra "Chamada concluída." e "Registrar a aula".
- Ao lado de "Chamada": "Toque em quem veio" enquanto aberta, o resumo ("3 presentes · 2 faltas") quando concluída e "A chamada abre em 20/10" em aula futura (sem toque).
- Linha: nome, nível em texto (faixa mantém o selo colorido), "Experimental" / "Avulso" / "Pacote", saldo do pacote, aniversário, troca de nível pela idade e o lembrete "Para hoje". Saíram avatar, vagas ocupadas e o quadro de contadores.

**Turma**
- Cabeçalho: uma linha (modalidade quando o nome da turma não a contém, horários, instrutor, cobrança curta e vagas): "Seg 08:00 · Profissional 1 · Curso até 18/12 · 4 de 10 vagas" ("Turma lotada" quando cheia; "Curso encerrado em 18/12"; "Pacote de aulas"; "Plano {nome}"). Preço e parcelas ficam em "Editar turma".
- Menu ⋮: "Editar turma", "Selecionar alunos" (liga a seleção em lote, com barra fixa "Todos", "Cancelar", "Mudar de turma" desde 13/11/2026 e "Cancelar matrícula") e "Ver aulas no calendário" e, com alunos ativos, "Cancelar turma" (08/12/2026). O ⋮ de cada aluno também tem "Mudar de turma" ([product/30](30-graduacao-em-grupo-e-troca-de-turma.md) §2). "Matricular alunos" segue como botão principal (largura toda no celular).
- **Atalho da aula:** "Hoje 08:00 · Fazer chamada ›" (sem permissão de chamada: "Ver aula"); sem aula hoje, "Próxima aula Seg, 20/10, 08:00 · Ver aula ›". Hoje com mais de uma aula: a que já começou mais recente, senão a primeira (`pickNextSession`, `features/turmas/next-session.ts`). Aula cancelada não conta; procura nos próximos 14 dias.
- Abas só quando há lista de espera (a aba aparece com alguém nela) ou avaliações; "Matriculados" virou "Alunos". Busca a partir de 9 alunos.
- Linha: nome e nível em texto; **alertas só quando pedem atenção**: "Presença baixa" (abaixo de 75%), "Pagamento atrasado" (com `billing:view`), "Última aula do pacote" e "Sem pacote"; mais "Pacote" (mensalidade paga com pacote) e "Concluído". Tocar abre a ficha (com `clients:view`). Saíram avatar, telefone, "desde", o percentual de presença e a caixa "Selecionar todos".

## Notas: avaliações da turma (14/10/2026)

Fase 1 das notas (detalhe e decisões em [21-ideias-certificados-e-notas.md](21-ideias-certificados-e-notas.md), seções 2.1 e 2.2).

- **Liga por modalidade:** `Category.assessments` (`enabled`, `scale`: `zero_ten` | `zero_hundred` | `concept` | `pass_fail`, `passingGrade`). Modalidade nova segue a área (ligada em idiomas, música e cursos livres); o editor da modalidade tem "Esta modalidade tem avaliações", a escala e a nota mínima.
- **Avaliação pertence à turma** (`Assessment`: nome, data, peso > 0 com padrão 1, etapa da trilha opcional, `modalityId` da turma na criação) e guarda as notas dos alunos (`grades[]`: `graded` com valor, `absent` ou sem linha = sem nota).
- **Detalhe da turma:** aba "Avaliações" só com a modalidade ligada; lançamento por avaliação só para matriculados ativos, com validação na escala.
- **Boletim "Notas"** ao lado de Graduação e Registros de aula (lista de alunos, lista da turma e chamada).
- **RBAC:** `grades:manage` (dono, gerente, professor). O professor só lança nas turmas em que é o instrutor titular, regra aplicada no `gradesService` (primeiro escopo de turma do professor feito no serviço; a chamada segue sem escopo). Ver é `classes:view`.
- Regras puras (escala, validação, média ponderada, arredondamento) em `@gestarahub/core/grades`.


## Correções da rodada de testes (18/10/2026)

Prioridade 1 do [relatório da rodada](../qa/2026-10-18-rodada-de-testes.md).

- **Chamada com "Salvar" (12/11/2026, a pedido; antes cada toque gravava na hora):** o toque muda só a tela. "Salvar" ou "Concluir chamada" mandam tudo numa gravação só (`saveAttendance`, status por aluno, tudo ou nada) e a aula é relida uma vez. "Todos vieram" também só marca na tela. A presença gasta a aula do pacote ao salvar.
- **Sair sem salvar** pergunta "Sair sem salvar a chamada?" ao recarregar ou fechar a aba, ao clicar num link (menu, "‹ Voltar") e no voltar do navegador ou no gesto de voltar do iPhone (`lib/unsaved-changes.ts`).
- **Rascunho no aparelho:** os toques ficam guardados no navegador (por pessoa e aula, 7 dias; `features/turmas/attendance-draft.ts`). Se o app fechar no meio (bateria, trocar de app no celular, onde o aviso de sair nem sempre aparece), ao reabrir a aula aparece "Chamada não salva de 12/11 às 19:40. Continuar de onde parou?" com "Continuar" e "Descartar". Continuar fica só com o que ainda muda a aula; tocar sem responder começa uma chamada nova.
- **Remover da aula** apaga a presença: voltar para a aula começa sem marcação e gasta o pacote de novo.
- **Aula que existe:** data real, entre o início e o fim da turma, no dia da semana e no horário da grade daquela data; em turma inativada, só as que já passaram. Senão, "Aula não encontrada" no detalhe e na chamada (data inválida na URL não derruba mais a tela).
- **Mudar o horário** vale daqui para frente: a grade antiga fica em `ClassGroup.scheduleHistory` até ontem (ou até hoje, se a chamada de hoje já foi feita), e as aulas passadas, a frequência e o calendário seguem no horário delas (`meetingSlotsOn`).
- **Avulso ou experimental que se matricula depois** segue como reserva nas aulas de antes da matrícula (não vira matriculado no passado nem gasta pacote ao remarcar).
- **Conflito de horário** (professor e aluno) só com turma que tenha dias em comum daqui para frente: curso encerrado não bloqueia o próximo curso no mesmo horário nem a matrícula do aluno (`periodsOverlap`).
- **Turma inativada:** selo "Inativo" com "Reativar turma" no menu, sem "Matricular alunos" nem próxima aula; o serviço recusa a matrícula ("Turma inativada. Reative para matricular.") e, ao inativar, cancela as reservas futuras e as avulsas em aberto delas.
- **Professor:** vê e age só nas turmas em que é o titular e nas aulas em que substitui (doc 06).
- **Duas abas abertas:** cada leitura e gravação relê o banco salvo se outra aba gravou, e a tela da outra aba se atualiza sozinha (mock; some com o backend).

### Prioridade 2 (18/10/2026)

- **Concluir chamada sem ninguém presente** pede confirmação ("Ninguém veio?") antes de marcar falta em todos (TUR-17).
- **Trocar a forma de cobrança** de turma com matriculados confirma antes, explicando o que acontece com as cobranças (TUR-15).
- **Registro da aula:** um por aula. Registrar de novo abre o que já existe e atualiza (esvaziar um aluno apaga o registro dele); aula futura não aceita registro; o título usa a data ("Aula de 21/09"). O lembrete "Para hoje" vale só até a próxima aula da turma depois do registro; de outra turma, por 7 dias (TUR-16, ALU-05, ALU-06).
- **Evolução:** graduação não aceita data futura; o chip de avanço mostra o grau ("Faixa Azul · 2º grau"); trocar a trilha da modalidade devolve ao primeiro nível da idade, sem grau, quem estava num nível que não existe mais (com confirmação na tela e na Auditoria); "Trocar faixa" pela idade aparece na lista e na ficha; os selos usam a palavra da trilha de cada aluno; o primeiro nível criado pelo registro da aula usa a data da matrícula, não "hoje" (ALU-04, 07, 08, 14, 15, 26).
- **Relatórios:** Lista de presença por turma e aula (padrão: a última aula do mês até hoje), com presente, falta, justificada e "a marcar"; relação de alunos só com quem já estava cadastrado no mês; churn pelas matrículas (início + novos − saídas = fim, por turma). Projeção financeira e desempenho de professores saíram do catálogo até existirem. CSV em pt-BR: rótulos, datas dd/MM/aaaa, valores "250,00" e nome `relatorio-<tipo>-<mês>.csv`.
- **Auditoria (ACE-18):** troca de instrutor numa aula e a volta do titular entram; a chamada só entra quando gasta ou devolve aula de pacote (marcar presença o dia todo encheria o registro).

### Prioridade 3 (18/10/2026)

- Ocupação num formato só: "3 de 10 alunos" (ou "Turma lotada").
- "Ver aulas no calendário" abre o calendário só com a turma (`/classes/calendar?class=<id>`), com "Ver todas" para tirar o filtro.
- Selo do pacote do aluno: "Restam 7 de 10".

### Achados sem prioridade (18/10/2026)

- **Notas (ALU-28):** avaliação não aceita data futura; o lançamento só lista quem já estava na turma no dia da avaliação ("entrou na turma depois da avaliação").
- **Graduação (ALU-36):** "Escolher outra" que volta de nível ou pula níveis confirma antes.
- **Etapa apagada em uso (ALU-27):** salvar a modalidade sem uma etapa que tem aluno confirma antes; o aluno volta ao primeiro nível da idade, sem grau. A ficha diz quando o aluno está em turmas de modalidades sem trilha.
- **Editar turma (TUR-20):** modalidade ou professor inativos aparecem marcados "(inativa)"/"(inativo)" com dica; inativar a modalidade diz quantas turmas continuam.
- **Avisos da turma (TUR-26):** "Pagamento atrasado" só do que a turma cobra (nada na turma sem cobrança); curso encerrado sem "Presença baixa" e sem vagas; o selo "Ativo" só aparece quando não está ativa; acima da capacidade, "3 alunos (capacidade 1)".
- **Início e horário (TUR-28):** turma que ainda não começou mostra "Começa em dd/MM"; sem encontros, "Sem horário".

## Dias sem aula (10/12/2026)

Cancelar uma aula, parar uma turma por uns dias, ausência de quem dá a aula, feriado e recesso são uma exceção de calendário só, por cima do horário semanal. A aula continua no calendário como "Cancelada", sem chamada, e não conta na frequência, no pacote nem no pagamento por aula. Regras, decisões e etapas em [product/32](32-dias-sem-aula-e-excecoes-de-calendario.md).
