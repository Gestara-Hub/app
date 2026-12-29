# 26 — Painel administrativo do GestaraHub (`apps/admin`)

Data: 2026-10-24. Status: Feito (fases 0 a 8; 1C WhatsApp e itens da seção 17 ficam para depois).
Código: `apps/admin`, `packages/contracts`, `packages/core`, `apps/supabase/migrations/…050 a …057`. Em `apps/web`: "Fale com a gente", comunicados, cortesia no plano, recusa de administrador e de espaço inativo.
Testes: `apps/admin/src/**` (guia: [guides/21](../guides/21-painel-admin-local.md)). Regra do projeto: e2e só quando o dono pedir.

> Para quem é: o dono do GestaraHub (responsável único pela plataforma) e, depois, a equipe interna. Não é uma tela dos clientes. Domínio, hospedagem e variáveis são decisões e tarefas do dono; a seção 12 lista o que fazer.

## 1. Decisão proposta

Criar um segundo app no mesmo monorepo, `apps/admin`, com login e domínio próprios, para o GestaraHub **gerenciar os espaços (tenants), atender o suporte, acompanhar a saúde do sistema, conceder e ajustar planos e falar com os clientes**. Ele reaproveita `@gestarahub/contracts`, `@gestarahub/core`, o mesmo banco Supabase e as mesmas migrações.

Por que app separado e não rotas `/admin` no `apps/web`:

- O painel usa a chave de serviço do Supabase (`SUPABASE_SERVICE_ROLE_KEY`), que passa por cima da separação entre espaços. Essa chave não deve existir no deploy que os clientes acessam.
- Um erro de rota ou de permissão no app dos clientes não pode expor o painel.
- Login próprio, com verificação em duas etapas obrigatória, sem "espaço" e sem a sessão de tenant do `proxy.ts`.
- Deploys independentes: mexer no painel não derruba o app dos clientes.

Rejeitado: repositório novo (duplicaria contratos e regras) e rotas `/admin` no `apps/web` (só serviria como versão descartável da caixa de suporte).

## 2. Princípios

1. **Menor poder possível.** Por padrão o painel mostra números, estados e erros mascarados. Dados pessoais de alunos (nome, CPF, telefone) ficam fechados.
2. **Abrir dado de um espaço exige motivo.** "Entrar como suporte" (seção 6.3) pede um motivo, vale por tempo curto e fica na auditoria da plataforma.
3. **Toda ação grava quem, quando, em qual espaço e por quê.** A auditoria da plataforma é separada da auditoria dos espaços (`audit_logs`) e ninguém a edita.
4. **Plano pago continua sendo gravado só pelo servidor** (regra do `SERVER_WRITTEN`, achado 66). O admin concede plano por uma ação de servidor própria, com motivo.
5. **Sem jargão e sem número inventado**, como no resto do produto. Texto em português, código em inglês.
6. **Começar pequeno.** Cada fase entrega algo que já serve sozinho (seção 10).

## 3. Quem usa

Hoje só o dono usa. Mas o painel nasce com **cadastro de administradores**: outras pessoas podem ser convidadas, com um papel, e **só entram neste sistema, nunca no app dos clientes (`apps/web`)**.

| Papel | O que pode | Observação |
| --- | --- | --- |
| `platform_owner` | Tudo: espaços, planos, concessões, suporte, comunicados, equipe, LGPD | Você |
| `platform_support` | Atender o suporte, ler espaços, comunicados | Atendimento |
| `platform_finance` | Ler assinaturas e receita; conceder cortesia e carência | Financeiro |
| `platform_viewer` | Só leitura de números e saúde | Sócios, dev |

**Isolamento nos dois sentidos** (a pessoa do painel nunca vira usuário de um espaço, e o usuário de um espaço nunca entra no painel):

- O painel só aceita login de quem tem linha em `platform.admins` (e com 2FA ativo). Quem só existe em `public.users` é recusado.
- O `apps/web` só abre sessão para quem tem linha em `public.users` com espaço. Quem só existe em `platform.admins` é recusado, mesmo com senha certa. Teste automatizado nos dois lados (seção 11).
- O convite do painel cria o usuário de autenticação com um marcador (`app_metadata.platform = true`) que o `apps/web` rejeita antes de qualquer consulta.

## 4. Arquitetura

```
apps/
  web/       app dos clientes (já existe)
  admin/     painel do GestaraHub (novo)
  supabase/  migrações
packages/
  contracts/ tipos (novos tipos de suporte, comunicados e papéis de plataforma)
  core/      regras puras (planos, datas, fuso, formatação)
```

- **Stack:** a mesma do `apps/web` (Next.js App Router, React 19, TypeScript, Tailwind, shadcn/ui, TanStack Query, Zod), para o time não aprender duas coisas. Tabelas simples e densas, sem o refino visual do app dos clientes.
- **Acesso a dados (decisão do dono: mesmo projeto Supabase, schema próprio):**
  - As tabelas do painel moram no schema `platform` (não em `public`). O schema `platform` **não é exposto** na API do Supabase (fora de `api.schemas`), então nem o navegador nem o `apps/web` conseguem consultá-lo.
  - O `apps/admin` acessa o banco **só pelo servidor**, com uma conexão direta de Postgres usando um papel próprio (`platform_app`), e não com a chave `service_role`. Esse papel tem `ALL` no schema `platform`, `SELECT` nas tabelas de `public` que o painel consome (organizations, users, subscription_events, error_logs, job_runs, webhook_events, audit_logs, online_payments, legal_consents) e **nenhum** `INSERT/UPDATE/DELETE` direto em `public`.
  - Escritas em `public` (plano concedido, inativar espaço, reabrir) passam por funções `SECURITY DEFINER` em `platform` (por exemplo `platform.apply_plan_grant`), uma por ação, que validam, gravam e deixam a auditoria. Isso mantém a regra de que o plano pago só é gravado pelo servidor.
  - O papel de aplicação do `apps/web` (`authenticated`, `anon`) não tem `USAGE` em `platform`. RLS ligada em todas as tabelas do schema, sem policy para eles.
- **Login:** Supabase Auth do mesmo projeto, com a tabela `platform.admins` ligada a `auth.users` e o marcador de plataforma (seção 3); e-mail e senha mais TOTP obrigatório, reaproveitando a lógica de `technical/17`. Sessão cai com 12 h sem uso e, mesmo em uso, 7 dias depois da entrada (antes de 24/12/2026: 8 h fixas), sem "lembrar dispositivo".
- **Divisão de código:** `apps/admin/src/features/<área>` (spaces, support, health, plans, announcements, team), `services/` para os dados e `lib/` para a sessão. Mesmas fronteiras de importação do `apps/web` (eslint).
- **Uma consulta por conexão (15/12/2026):** o painel travou duas vezes ao abrir Configurações. A tela fazia mais consultas ao mesmo tempo do que o pool tinha de conexões (5); o `postgres.js` empilhava a seguinte numa conexão ocupada, e o pooler do Supabase (modo transação) entregava pela metade. Sinal em `pg_stat_activity`: `platform_app` com `state = active` e `wait_event = ClientRead` por minutos. Agora `lib/server/query-gate.ts` faz cada consulta esperar a vez (6 por vez, 10 conexões), Configurações lê `platform.settings` uma vez só e as telas param em 60 s. `max_pipeline: 0` não serve: quebra `sql.begin()`. Teste: `query-gate.db.test.ts`.
- **Variáveis de ambiente:** a conexão do admin usa `PLATFORM_DATABASE_URL` (papel `platform_app`); o painel não precisa da `SUPABASE_SERVICE_ROLE_KEY`, e nenhuma variável do admin vai para o `apps/web`. Para convidar admins e redefinir 2FA, uma chave de serviço só do Auth, restrita a esse uso, fica em um módulo isolado.
- **Domínio:** `admin.gestarahub.com.br` (a registrar no DNS pelo dono), com opção de limitar por IP ou VPN depois.

## 5. Modelo de dados (migrações novas, em `apps/supabase/migrations`)

Rascunho para validar antes de criar as migrações.

| Tabela | Para quê | Campos principais |
| --- | --- | --- |
| `platform.admins` | Quem entra no painel | `id`, `auth_user_id`, `name`, `email`, `role`, `status`, `two_factor_enabled`, `created_at` |
| `platform.support_threads` | Uma conversa de suporte | `id`, `organization_id`, `user_id`, `channel` (`chatbot`), `status` (`open`, `waiting_customer`, `waiting_us`, `resolved`), `subject`, `origin_screen`, `error_reference`, `assigned_to`, `last_message_at`, `created_at`, `resolved_at` |
| `platform.support_messages` | Mensagens da conversa | `id`, `thread_id`, `author` (`customer`, `bot`, `staff`), `staff_id`, `body`, `attachments`, `created_at` |
| `platform.audit_logs` | Auditoria do painel (só acrescenta) | `id`, `admin_id`, `action`, `organization_id`, `target`, `reason`, `before`, `after`, `ip`, `created_at` |
| `platform.plan_grants` | Planos concedidos pelo painel (cortesia, carência, ajuste) | `id`, `organization_id`, `tier`, `interval`, `kind` (`courtesy`, `grace`, `correction`), `starts_on`, `ends_on`, `reason`, `granted_by`, `revoked_at` |
| `platform.announcements` | Comunicados aos donos de espaço | `id`, `title`, `body`, `audience` (`all`, `plan`, `area`, `spaces`), `audience_filter`, `starts_at`, `ends_at`, `severity`, `created_by` |
| `platform.announcement_reads` | Quem já viu | `announcement_id`, `user_id`, `read_at`, `dismissed_at` |
| `platform.space_notes` | Anotações internas sobre um espaço | `id`, `organization_id`, `admin_id`, `body`, `pinned`, `created_at` |
| `platform.support_access_sessions` | "Entrar como suporte" | `id`, `admin_id`, `organization_id`, `reason`, `scope`, `started_at`, `expires_at`, `ended_at` |

Já existem e o painel só lê: `organizations`, `users`, `subscription_events`, `error_logs`, `job_runs`, `webhook_events`, `audit_logs`, `online_payments`, `legal_consents`, `rate_limits`.

Pergunta de modelagem aberta: guardar o "último acesso" do espaço. Hoje não há coluna; dá para ler `last_sign_in_at` do Supabase Auth pelo servidor (sem coluna nova) ou gravar `last_active_at` em `organizations` por uma rotina leve. Recomendo o primeiro na fase 2.

## 6. Funcionalidades

### 6.1 Início (visão geral)

Uma tela com o estado do negócio em um olhar:

- **Cartões (no máximo 4):** espaços ativos (com variação em 30 dias), assinantes pagos, chamados abertos (com "sem resposta há mais de 24 h" em destaque) e erros novos de hoje.
- **Lista "precisa de atenção":** espaços com pagamento vencido na carência, assinatura removida no parceiro, rotina que falhou, erro novo repetido em mais de um espaço, chamado sem resposta.
- **Atalhos:** abrir chamados, buscar um espaço, criar comunicado.
- **Atividade recente:** últimas ações do painel (da `platform.audit_logs`).

### 6.2 Espaços (tenants)

**Lista** (paginada no servidor, busca por nome, e-mail do dono ou id):

| Coluna | Origem |
| --- | --- |
| Nome e área | `organizations` (`classSegment`, `customSegmentProgression`) |
| Plano e situação | `subscription` (tier, interval, status, `renewsOn`) |
| Dono | `users` (perfil `owner`) |
| Alunos ativos, turmas ativas | contagens (visão materializada ou consulta agregada) |
| Recebimento online | `gateway_status` da subconta |
| Último acesso | Supabase Auth `last_sign_in_at` |
| Criado em | `organizations.created_at` |

**Filtros:** plano, situação (ativo, em carência, revertido ao Grátis, cancelado), área, recebimento online ativo, criado nos últimos 7/30 dias, sem acesso há 30 dias, com erro nas últimas 24 h. **Ordenação:** nome, criação, último acesso, renovação. **Exportar CSV** da lista filtrada (sem dados pessoais).

**Ficha do espaço** (abas):

1. **Resumo:** dados do espaço, dono (nome e e-mail, para contato), plano, próxima renovação, uso (alunos, turmas, professores), fuso, aceite dos termos (versão e data).
2. **Assinatura:** histórico do plano (`subscription_events`, com o autor "Sistema" nas rotinas), cobranças da assinatura no Asaas, troca marcada, carência. Botões da seção 6.4.
3. **Saúde:** erros do espaço (agrupados, mascarados, com o código que o usuário viu), execuções da rotina diária, avisos do Asaas recebidos e ignorados.
4. **Recebimentos online:** situação da subconta (aprovada, pendente), tarifas sincronizadas, pagamentos online dos últimos 30 dias (contagem e valor, sem o nome do aluno), webhook da subconta. Desde 14/12/2026, o pedido de encerramento feito pelo dono na Zona de perigo aparece aqui, com "Marcar encerrada" e "Cancelar pedido" (só o proprietário, motivo obrigatório, `platform.set_gateway_closure`); a tela inicial conta os pedidos e Espaços filtra por "Encerramento de conta pedido" (doc `product/24` §8.1). Exclusão do espaço (14/12/2026): espaço com a exclusão agendada pelo dono tem o selo "Exclusão agendada", o resumo mostra quem pediu e as datas, a tela inicial conta os agendados (e os que passaram dos 30 dias), Espaços filtra por "Exclusão agendada" e "Reativar" (Dados e LGPD) desfaz o pedido. Passados os 30 dias, "Excluir de vez" aparece em Dados e LGPD (`platform.purge_space`, migração 124, depois os arquivos e os logins com a chave de serviço); o espaço fica "Excluído de vez", Espaços filtra por "Excluídos de vez" e "Terminar a exclusão" repete arquivos e logins que falharam (doc `product/24` §8.3).
5. **Suporte:** conversas do espaço e as anotações internas (`space_notes`).
6. **Auditoria:** o que o painel fez neste espaço e as últimas ações dos donos (resumo do `audit_logs`, sem detalhe de aluno).
7. **Ações perigosas:** inativar espaço, reabrir, exportar dados do espaço (LGPD), excluir (ver 6.8).

### 6.3 "Entrar como suporte"

Para entender um problema real, o suporte às vezes precisa ver a tela do cliente. Fluxo:

1. Na ficha do espaço, "Ver como suporte", com motivo obrigatório (texto livre e um tipo: "dúvida do cliente", "erro", "cobrança", "outro") e, se vier de um chamado, o chamado ligado.
2. Cria `support_access_sessions` com validade de 30 minutos (renovável uma vez), grava na auditoria da plataforma e **na auditoria do próprio espaço** ("Suporte do GestaraHub acessou a conta", visível ao dono).
3. Abre uma visão **somente leitura** do espaço (sem botões de gravar, sem enviar mensagem, sem cobrar). Fase 1 dessa função: só telas de configuração, plano, turmas e cobranças sem nome de aluno; ficha de aluno só com um segundo motivo.
4. Qualquer escrita em nome do cliente é uma ação própria do painel (por exemplo "corrigir o fuso"), nunca pela visão de leitura.

### 6.4 Planos e assinaturas

- **Ver** o plano de cada espaço, o histórico, a renovação e o que o cliente vê ("Seu plano renova em ...").
- **Conceder cortesia:** plano Profissional por N dias (para pilotos e parceiros), com motivo e data de fim. Ao acabar, volta ao Grátis pela rotina diária com o aviso de sempre.
- **Estender carência:** somar dias à tolerância de 5 dias quando houver problema nosso (por exemplo, Pix fora do ar).
- **Corrigir plano:** ajustar tier e intervalo quando um pagamento caiu e o webhook não chegou, com a conferência no Asaas ao lado.
- **Cancelar assinatura no parceiro** e **reenviar a cobrança da diferença** (reaproveitando as ações de servidor que já existem em `services/subscription`).
- **Regras:** toda ação de plano pede motivo, grava em `plan_grants` e na auditoria; `subscription` continua sendo escrita só pelo servidor (o painel usa a mesma camada de ação que o webhook e a rotina). O cliente vê no histórico do plano a linha "Concedido pelo GestaraHub" (sem o nome da pessoa).
- **Catálogo de planos e preços:** tela só leitura na fase 3 (lê `config/subscription.ts`). Edição de preço pelo painel: fase posterior; hoje o preço vem de `config/subscription.ts` e está aprovado.

### 6.5 Suporte e chatbot inteligente

**Decisão do dono:** o chatbot é inteligente (responde dúvidas de uso), ajuda a abrir o chamado e o suporte responde depois pelo app, e-mail e WhatsApp.

**No app dos clientes (`apps/web`):**

- Botão "Fale com a gente" no menu do usuário (item próprio, separado de "Ajuda", desde 15/12/2026) e no fim do painel de Ajuda, na tela de Planos e no aviso de erro ("Algo deu errado. Código ABC123"), já com o código preenchido.
- Janela lateral de conversa. O bot abre perguntando "Como posso ajudar?" com atalhos (dúvida de uso, problema ou erro, cobrança e plano, sugestão).
- A conversa já sai com o contexto, sem a pessoa digitar: espaço, usuário, perfil, plano, área, tela de origem, versão do app e o código do erro.
- Anexo de imagem (captura de tela), com limite de tamanho e tipo.
- Respostas do suporte aparecem na mesma janela (bolinha de "nova resposta" no sino).

**Como o bot responde (inteligente, mas com limites):**

1. **Base de conhecimento:** as docs voltadas ao usuário (guias de uso, regras de cobrança, turmas, planos), reunidas em trechos e buscadas por similaridade (busca no banco com `pgvector`, no schema `platform`). Reindexa quando a doc muda (rotina que roda no deploy). Fonte única: `docs/`, sem manter outra cópia.
2. **Modelo:** a API da Anthropic (Claude), chamada só pelo servidor, com instruções de sistema fixas, as pontas da conversa e os trechos achados. A chave fica no servidor do admin.
3. **Resposta com origem:** sempre cita a tela ("Configurações > Plano") e o trecho da doc de onde veio; sem trecho que sustente, diz que não sabe e **oferece abrir o chamado** (nunca inventa).
4. **O que o bot nunca faz sozinho:** prometer reembolso, prazo, desconto ou mudança de plano; mexer em dado do cliente; responder sobre valores de cobranças específicas. Nesses assuntos só abre o chamado e avisa que um humano responde.
5. **Abrir chamado:** o bot resume o problema em uma frase, confirma com a pessoa ("Posso enviar isso para o suporte?") e cria o chamado com o resumo, a conversa inteira e o contexto. Pede o telefone para o WhatsApp quando a pessoa quer essa via (com o consentimento registrado).
6. **Privacidade:** o modelo recebe a pergunta, o contexto do espaço (plano, área, tela) e trechos de doc; **nunca** dados de alunos, CPF, telefones de terceiros ou valores de cobranças. Mensagens da pessoa passam pelo mascaramento de `lib/log` antes de ir ao modelo. A conversa fica guardada por 12 meses e entra na política de privacidade (item novo a redigir).
7. **Medição:** cada resposta tem "Ajudou?" (sim/não). A tela de Suporte mostra: perguntas resolvidas pelo bot, chamados abertos depois do bot, assuntos mais frequentes e perguntas sem resposta (viram pauta de doc nova). Isso também reduz o seu trabalho no suporte.
8. **Custo:** limite de mensagens por usuário por dia e por espaço, e um teto mensal de gasto com alarme. Cada resposta registra tokens usados.

**Respostas do suporte e canais (decisão do dono):**

- **Inicialmente:** pelo app (a conversa) e por e-mail.
- **Depois:** WhatsApp, para o número de quem abriu o chamado pelo app, com consentimento. Exige uma linha de WhatsApp da plataforma (a oficial da Meta, que também serve para os avisos dos espaços Pro); só entra quando a conta estiver aprovada. A resposta que você escrever no painel sai pelos canais escolhidos pela pessoa; o que ela responder por e-mail ou WhatsApp volta para a mesma conversa (e-mail por endereço de resposta com o código do chamado, WhatsApp pelo número).
- Sem resposta da pessoa em 7 dias, o chamado vai para "resolvido" com aviso; ela reabre respondendo.

**No painel:**

- **Caixa de entrada** com filtros (abertas, aguardando cliente, aguardando nós, resolvidas), busca (assunto, espaço, usuário), ordenação por tempo parado, marcação de **urgente** (o bot marca quando a pessoa não consegue entrar, cobrar ou receber) e contador desde a última mensagem do cliente.
- **Conversa:** histórico com o que o bot já respondeu e o resumo dele no topo, dados do espaço ao lado (plano, área, erros recentes do mesmo código, último acesso), notas internas, mudar status, ligar a um erro (`error_logs`).
- **Respostas prontas** (tabela `platform.support_macros`, desde 15/12/2026 na tela Textos prontos, §24) com variáveis `{nome}` e `{espaco}`, e botão "sugerir resposta": o mesmo bot prepara um rascunho que você revisa e envia (nunca sai sozinho).
- **Você sozinho no suporte:** o aviso de chamado urgente e o resumo diário (abaixo); sem horário de atendimento por enquanto.
- **Avaliação:** ao resolver, o cliente responde "Ajudou?" e a média aparece no Início.
- **Notificação para você:** e-mail (e depois WhatsApp) para chamado urgente e um **resumo diário** dos demais, em vez de um aviso por mensagem; assim o suporte não interrompe o seu outro trabalho.

**Prazo de resposta (decisão do dono):** a meta é responder em **no máximo 2 dias úteis**, para qualquer plano. É uma meta, sem bloqueio nem multa.

| Situação | Como funciona |
| --- | --- |
| Dúvida de uso | O bot responde na hora, 24 horas por dia; você só entra quando ele não resolve |
| Chamado | Meta de 2 dias úteis até a primeira resposta; a lista mostra verde (no prazo), amarelo (último dia) e vermelho (passou) |
| Urgente (não consegue entrar, cobrar ou receber) | O bot marca como urgente e você recebe aviso imediato por e-mail (e depois WhatsApp); a meta continua sendo a mesma |

A janela do chat diz ao cliente "Respondemos em até 2 dias úteis". **Sem horário de atendimento por enquanto**: não há mensagem de ausência nem expediente configurado; entra depois, se fizer falta. Se o volume crescer, o primeiro ajuste é contratar atendimento, não apertar o prazo.

### 6.6 Saúde do sistema

- **Erros:** lista de `error_logs` agrupados por impressão (`fingerprint`), com contagem, primeiro e último registro, espaços afetados (contagem), origem (servidor, navegador, rotina, webhook) e o código mostrado ao usuário. Filtros por origem, nível, espaço e período. Ação "marcar como conhecido" (silencia do resumo diário).
- **Busca por código:** o suporte cola o código que o cliente mandou e cai na linha do erro e no espaço.
- **Rotinas:** `job_runs` (a diária, a de aniversários, a de lembretes) com última execução, duração, resultado e falhas; botão "rodar de novo" só para quem tem papel de dono e só em rotinas seguras (idempotentes).
- **Avisos do parceiro:** `webhook_events` (processados, repetidos, ignorados, com erro), com filtro por tipo (`PAYMENT_RECEIVED`, `SUBSCRIPTION_DELETED`...) e por espaço.
- **Integrações:** painel de estado do Asaas (conta principal e subcontas aprovadas, pendentes e com problema), Amazon SES e Supabase (uso de banco e armazenamento, quando houver API para isso).
- **Desempenho:** ações mais lentas do dia por espaço (a medição da fase de desempenho já registra tempos; expor só se houver custo baixo).

### 6.7 Receita e crescimento

(Os preços já estão aprovados em `product/13`: Profissional R$ 79,90/mês ou R$ 799/ano; Expansão R$ 199/mês ou R$ 1.990/ano. O que trava esta fase é o webhook da conta principal do Asaas, para conferir a receita.)

- **Assinantes:** total por plano, por intervalo e por área.
- **Movimento:** entradas (novos assinantes), saídas (cancelamentos e reversões ao Grátis) e trocas de plano, por mês.
- **Conversão:** quantos espaços Grátis viraram Profissional em 30/60/90 dias, e o tempo até a conversão.
- **Receita recorrente:** soma das assinaturas ativas (mensal e anual dividida por 12) e a taxa do Pix recebida pelo GestaraHub (split percentual por cobrança, doc 13 de 26/11/2026; antes R$ 1,99 e R$ 1,29 fixos), conferidas com o Asaas.
- **Retenção:** quantos espaços ativos há 30 dias seguem ativos hoje, e os que pararam de usar (sem acesso, sem chamada, sem cobrança).
- **Funil de ativação:** conta criada, configuração inicial concluída, primeira turma, primeiro aluno, primeira chamada, primeira cobrança, recebimento online ativo (alimenta o "primeiros passos" do app).

### 6.8 Dados e LGPD

- **Pedidos do titular:** registrar o pedido (acesso, correção, exclusão) com data, prazo de 15 dias e responsável; o painel só encaminha, o dono do espaço decide sobre os dados dos alunos dele (somos operadores).
- **Exportar os dados do espaço** (a pedido do dono, com ele autorizando): arquivo único, gerado no servidor, link com validade de 24 h.
- **Excluir espaço:** dois passos (inativar por 30 dias, depois excluir), com contagem de quantos alunos e cobranças serão apagados e exigindo a confirmação do nome do espaço. Cobranças pagas e documentos fiscais seguem a retenção do `product/24`.
- **Termos:** versão em vigor, quem já aceitou, quem falta (útil quando uma versão nova for publicada).

### 6.9 Comunicados

- **Criar comunicado:** título, texto curto, gravidade (informação, aviso, urgente), público (todos, por plano, por área, espaços escolhidos), início e fim.
- **Onde aparece:** faixa no topo do `apps/web` (como o aviso de renovação) e no sino, e opcionalmente por e-mail. O usuário pode dispensar; `announcement_reads` guarda quem viu.
- **Casos de uso:** manutenção programada, novidade, mudança de preço, termo novo, incidente em andamento.
- **Modelos prontos:** "Manutenção em {data}", "Parceiro de pagamentos instável".

### 6.10 Equipe do painel e auditoria

- **Usuários do painel:** convidar por e-mail, papel, ativar/desativar, redefinir a verificação em duas etapas. Última entrada e dispositivo.
- **Auditoria da plataforma:** lista filtrável (quem, ação, espaço, período) com o "antes e depois" e o motivo; só leitura e sem exclusão. Exportar CSV.
- **Alertas de segurança:** várias falhas de login, entrada de IP novo, "entrar como suporte" fora do horário comercial.

### 6.11 Configurações da plataforma

- **Parâmetros:** prazo da meta de resposta (2 dias úteis), dias de carência padrão, janela do resumo diário de erros, e-mail de suporte, limite de anexo.
- **Respostas prontas** do suporte e **modelos de comunicado**.
- **Modo de manutenção:** liga uma faixa no app dos clientes (via comunicado urgente).
- **Chaves e integrações:** só mostra se estão configuradas (sim/não); nunca exibe segredo.
- **Feito em 07/12/2026:** botões de emergência e liberação por espaço (seção 22).
- **Feito em 19/12/2026:** cartão "Suporte" em Configurações com a meta de resposta (dias úteis, vale no selo do prazo, no Início, na caixa de entrada e no resumo diário), o e-mail que recebe os avisos do suporte (vazio: ninguém) e os limites do assistente (mensagens por pessoa e por espaço por dia, orçamento do mês em reais). Grava em `platform.settings` como número (as funções do banco leem `(value)::int`), com auditoria "Mudou um parâmetro do suporte" (`SUPPORT_PARAMS` em `lib/server/platform-settings.ts`). O modo de manutenção e a lista de chaves configuradas seguem para depois.

## 7. Telas e navegação

```
Início
Suporte        (caixa de entrada, conversa, respostas prontas)
Espaços        (lista, ficha com abas)
Planos         (concessões, catálogo)
Saúde          (erros, rotinas, avisos do parceiro, integrações)
Receita        (assinantes, movimento, conversão, ativação)
Comunicados
Dados e LGPD   (pedidos, exportações, exclusões)
Equipe         (usuários do painel, auditoria)
Configurações
```

Padrões de tela: lista com busca, filtros e resumo no topo; ações de linha no menu "⋮"; confirmação para qualquer coisa que mexa em dinheiro, acesso ou exclusão; texto sem reticências cortando palavras; botões de 36 px. Reaproveitar os mesmos padrões de `docs/frontend/07`, adaptados a um painel denso.

## 8. Segurança e privacidade

1. **Autenticação:** senha forte (8+), TOTP obrigatório, bloqueio por tentativas (`rate_limits`), sessão de 12 h sem uso e 7 dias no máximo (decisão de 24/12/2026: só o proprietário usa o painel; o teto limita um cookie roubado), sem "lembrar dispositivo".
2. **Autorização:** papel checado no servidor em toda ação (`requirePlatformRole`), nunca só na tela. Teste de unidade por papel.
3. **Chave de serviço:** só no servidor do admin; nunca em código de navegador, log ou mensagem de erro; rotacionável.
4. **Dados pessoais:** respostas de lista nunca trazem nome, CPF, telefone ou e-mail de aluno. Nome e e-mail do **dono** do espaço aparecem para contato. Telefones e CPFs mascarados (como em `lib/log`).
5. **Auditoria dupla:** o painel grava na sua auditoria e, em ações que tocam o espaço (acesso como suporte, plano concedido), também na do espaço, visível ao dono.
6. **Imutabilidade:** `platform.audit_logs` sem update e sem delete (mesmo padrão de `audit_logs`, migração `...44`).
7. **LGPD:** somos operadores dos dados de alunos e controladores dos dados de donos de espaço; o painel respeita essa divisão e registra a base legal de cada acesso (motivo).
8. **Cabeçalhos e rede:** CSP restrita, `X-Frame-Options`, domínio isolado do app dos clientes (cookie não compartilhado), opção de restringir por IP.
9. **Segredos e CPF** nunca em código, log, PR ou memória (regra do repositório).

## 9. Integrações do painel

- **Asaas:** consulta de assinatura e cobrança da conta principal, estado das subcontas, reenvio de cobrança. Somente leitura do Asaas pelo MCP de documentação; as chamadas reais são do código, em sandbox até a produção. Webhook da conta principal (pendência de produção) é pré-requisito para a receita da fase 4.
- **Amazon SES:** envio das respostas do suporte e dos comunicados por e-mail (em produção, fora do Sandbox, em `us-east-2`).
- **Supabase Auth (admin API):** último acesso, redefinir 2FA do painel.
- **Resumo diário de erros:** passa a incluir o link do painel (hoje vai só por e-mail).
- **PostHog:** só do app dos clientes; o painel não usa análise de uso de terceiros.

## 10. Fases e entregas

Cada fase tem um critério de pronto e pode ser lançada sozinha. Tamanho relativo: P (poucos dias), M (cerca de uma semana), G (mais de uma semana).

| Fase | Entrega | Pronto quando | Tam. |
| --- | --- | --- | --- |
| 0. Alicerce | `apps/admin` criado, login com TOTP, papel `platform_owner`, auditoria da plataforma, deploy de teste, lint e typecheck no CI | Você entra no painel vazio, com 2FA, e a ação de login aparece na auditoria | M |
| 1. Fale com a gente | Botão e janela de conversa no `apps/web`, tabelas de suporte no schema `platform`, caixa de entrada e conversa no painel, e-mail de resposta, ligação com o código de erro, aviso de urgente e resumo diário para você | Um cliente manda mensagem, você responde pelo painel e ele vê a resposta no app e no e-mail | M |
| 1B. Chatbot inteligente | Base de conhecimento a partir de `docs/`, busca por similaridade, resposta com origem, abrir chamado pelo bot, "Ajudou?", limites de custo e privacidade, rascunho de resposta para você | O bot responde dúvidas comuns citando a doc e abre chamado com resumo quando não sabe; nenhuma resposta traz dado de aluno | G |
| 2. Espaços (leitura) | Lista com filtros, ficha do espaço (resumo, assinatura, saúde, auditoria), anotações internas, último acesso | Achar qualquer espaço em segundos e ver plano, erros e histórico sem abrir o banco | M |
| 3. Planos e assinatura | Cortesia, carência estendida, correção de plano, cancelar e reenviar cobrança, catálogo em leitura, `plan_grants` | Conceder 30 dias de Profissional a um piloto e o espaço voltar ao Grátis sozinho no fim | M |
| 4. Saúde | Erros agrupados, busca por código, rotinas, avisos do parceiro, integrações, "marcar como conhecido" | Um erro novo aparece na tela do dia seguinte com os espaços afetados, e a busca por código acha o espaço | M |
| 5. Comunicados | Comunicados com público e faixa no app | Um aviso de manutenção aparece só para os públicos escolhidos e some no fim | M |
| 6. Equipe e LGPD | Convite de usuários do painel e papéis, pedidos do titular, exportação e exclusão de espaço, alertas de segurança | Um segundo atendente entra só com o papel de suporte e não vê plano nem receita | G |
| 7. Receita e crescimento | Assinantes, movimento, conversão, receita recorrente, retenção e funil de ativação | Os números batem com o Asaas em uma conferência manual | G |
| 8. Entrar como suporte | Sessão com motivo e validade, visão somente leitura, auditoria dupla | O dono do espaço vê no histórico quando o suporte entrou e por quê | G |

Ordem recomendada: 0, 1, 1B, 2, 4, 3, 5, 6, 8, 7. O WhatsApp como canal de resposta (fase 1C) entra quando a conta do WhatsApp da plataforma estiver aprovada. A 7 espera o webhook da conta principal do Asaas (os preços já estão aprovados).

## 11. Testes

- **Vitest (rápido):** regras puras (papéis, concessão e fim de cortesia, carência, cálculo de receita recorrente, mascaramento) e serviços sobre o mundo de testes.
- **`test:db`:** RLS das tabelas novas (usuário comum não lê nada), auditoria imutável, `plan_grants` e a rotina que reverte plano ao fim da cortesia.
- **Segurança:** teste que um perfil de tenant não acessa nenhuma rota nem tabela do painel, e que cada papel de plataforma só faz o que a matriz permite.
- **e2e (Playwright):** login com TOTP, caixa de suporte, ficha do espaço, concessão de plano. Só quando o dono pedir; entram na rodada final, não a cada mudança.
- **Manual:** roteiro por fase em `docs/guides/` (como foi feito com o teste geral), incluindo a conferência de receita com o Asaas.

## 12. O que preparar na infra (por conta do dono)

O código fica pronto no repositório; estes passos são de configuração:

| Item | Para quê |
| --- | --- |
| Projeto novo na hospedagem para `apps/admin` (preview e produção) | Deploy independente |
| Domínio e DNS de `admin.gestarahub.com.br` | Endereço do painel |
| Variáveis de ambiente do admin (chave de serviço, URL e chave pública do Supabase, e-mail, segredo de sessão) | Configuração sem segredo no código |
| Proteção da branch principal e CI do novo app | Mesmo padrão do `apps/web` |
| Configurar as credenciais AWS SES e sair do Sandbox | E-mails de suporte e comunicados |
| No mesmo projeto Supabase: criar o schema `platform` e o papel `platform_app` (migração), sem expor o schema na API | Onde moram `platform.admins` e as tabelas do painel |
| Chave da API da Anthropic (só no servidor do admin) e teto de gasto | Chatbot inteligente |
| Linha de WhatsApp da plataforma na Meta (depois) | Resposta de suporte por WhatsApp |


## 13. Decisões e perguntas

**Decididas pelo dono em 24/10/2026:**

1. Perfil único hoje, com cadastro de outros administradores que só acessam o painel, nunca o `apps/web` (seção 3).
2. Chatbot inteligente que responde dúvidas de uso e ajuda a abrir chamado (6.5).
3. Resposta pelo app (primeiro), por e-mail e depois por WhatsApp, para quem abriu o chamado pelo app (6.5).
4. Mesmo projeto Supabase, schema próprio `platform`, com acesso de leitura ao `public` (seção 4).
6. Meta de resposta pensada para uma pessoa só (tabela em 6.5).
8. Preços já aprovados em `product/13` (a fase de receita só espera o webhook da conta principal).

5. "Entrar como suporte" fica para a fase 8, depois do chatbot (6.3).
7. Cortesias: só o `platform_owner` concede; os outros papéis ganham a permissão quando o dono configurar (6.4).
9. Teto de gasto com a IA: R$ 150 por mês, com alarme em 80% (6.5).
10. Meta de resposta: no máximo 2 dias úteis; sem horário de atendimento por enquanto (6.5).

**Em aberto:** nada que trave a fase 0. Ficam para quando chegarem: o texto da política de privacidade para as conversas do chatbot, e a conta do WhatsApp da plataforma.

## 14. Riscos

| Risco | Cuidado |
| --- | --- |
| Chave de serviço vazar ou ser usada sem rastro | Só no servidor do admin; toda ação passa por uma função que grava a auditoria; revisar as ações por papel |
| Painel virar atalho para ver dados de alunos | Dados pessoais fechados por padrão; acesso só com motivo, validade e auditoria dupla |
| Suporte sem fila e sem dono | Atribuição, meta de resposta e aviso de chamado parado no Início |
| Concessão de plano que "esquece" de acabar | A cortesia tem data de fim obrigatória e a rotina diária reverte, com o aviso ao dono |
| Receita divergente do Asaas | Conferência manual na fase 7 e o webhook da conta principal antes de confiar nos números |
| Custo de manter dois apps | Mesmo monorepo, mesma stack e pacotes compartilhados; o admin é propositalmente simples |

## 15. Documentos relacionados

[technical/17](17-verificacao-em-duas-etapas.md) (2FA), [technical/21](21-registro-de-erros.md) (erros), [technical/23](23-historico-em-segundo-plano.md) (rotinas e avisos), [technical/24](24-plano-gestarahub.md) (plano), [technical/25](25-pagamento-online.md) (pagamento online), [product/13](../product/13-modelo-de-negocio.md) (negócio e preço), [product/24](../product/24-diretrizes-exclusao-e-lgpd.md) (exclusão e LGPD).

## 16. Fase 0 feita (24/10/2026): o que existe e o que mudou do desenho

**Entregue:** `apps/admin` (Next 16, a mesma stack e o mesmo tema do web, com roxo da logo como cor de ação, menu lateral escuro e faixa de ambiente), login com senha e segundo fator obrigatório, sessão de 8 horas, auditoria, telas Início, Equipe (leitura) e Auditoria, schema `platform`, papel `platform_app` e o `pnpm admin:setup` / `pnpm admin:create-admin`.

**Decisões tomadas na construção**

- **Sem `service_role` no painel.** O painel só tem a conexão do papel `platform_app` (`PLATFORM_DATABASE_URL`). A chave de serviço do Auth aparece só no comando `admin:create-admin`, e nunca é gravada.
- **Marcador de plataforma** (`app_metadata.platform = true`): só o servidor grava (o teste confirma que o próprio usuário não consegue se promover). O `apps/web` recusa essas contas no login (`signInWithPasswordAction`), em `requireTenant` e em `getClientForTenant`.
- **E-mail único nos dois sentidos**, por gatilhos: `platform.admins` recusa e-mail de usuário de espaço e `public.users` recusa e-mail de administrador.
- **Cookies próprios** (`gestara-admin*`, `SameSite=Strict`) e dois cookies assinados (HMAC) com o início (teto de 7 dias) e o último uso (12 h sem uso; `gestara-admin-seen`, renovado pelo proxy a cada página aberta, menos pré-carregamento de link, que também renova o token do Supabase); o painel confere sessão, marcador, linha ativa, tempo e AAL2 em cada página e action (`getAdminContext`).
- **Auditoria sem chave estrangeira** para o administrador: é um livro de registro e nada pode alterá-la, nem apagar um administrador. O nome de quem fez fica gravado na linha.
- **Limite de tentativas falha fechado** (se o banco não responde, recusa), ao contrário do app dos clientes.
- `public.organizations` é a única tabela do `public` que o painel lê hoje (uma política `TO platform_app`); cada fase acrescenta as suas.
- O convite de novos administradores continua na fase 6; por ora, `pnpm admin:create-admin`.
- Os componentes de UI foram copiados do `apps/web` (sem o "descartar alterações" do web); um pacote de UI compartilhado fica para quando houver um terceiro app.

**Não coberto ainda:** testes e2e (só quando você pedir) e a verificação visual das telas.

## 17. Fases 1 a 8 feitas (24/10/2026): o que existe

Tudo na branch `painel-admin`, sem commit nas fases 1 a 8. Migrações `…051` a `…057`. Testes: `pnpm --filter @gestarahub/admin test:db` (77) e os de banco do web (`support`, `platformAdmin`, `courtesy`, `announcements`).

**Fase 1 e 1B, Fale com a gente e assistente.** No app dos clientes, "Fale com a gente" no painel de Ajuda e nos Planos (`features/support`, `services/support/*`). O assistente busca nos artigos de `docs/ajuda/*.md` (índice gerado por `pnpm --filter @gestarahub/web help:build`), responde com regras fixas (nunca promete reembolso nem prazo, mascara CPF, e-mail, telefone e cartão, passa a pessoa para a equipe com `[[humano]]` ou quando parece urgente) e tem limites (30 por pessoa/dia, 150 por espaço/dia, R$ 150/mês em `platform.settings`). Sem `ANTHROPIC_API_KEY` o assistente não responde e a conversa vai direto para a equipe. **Ajuda do app (24/10/2026, 18.2):** botão "?" na barra e item "Ajuda e suporte" no menu (antes "Ajuda") abrem um painel (`features/support/components/help-sheet.tsx`) com as dúvidas da tela atual (`helpForRoute`, pela linha `Onde:` dos artigos, só o que o perfil da pessoa pode abrir via `canAccessRoute`), busca livre e "Falar com a gente" com o texto digitado. Sem IA e sem custo. Cada card mostra título e descrição curta (linha `Resumo:` do artigo, ou a primeira frase) e abre o passo a passo no clique; passos com `[rótulo](/rota)` viram link para a tela; "Isso ajudou?" por card. O título do grupo é o nome real da tela (`lib/support/screen-names.ts`, com teste de cobertura). A busca (BM25) entende sinônimos e uma letra errada. Na base do painel: "Relatar problema", "Sugerir melhoria" e, no Painel do proprietário, "Rever o tour". Uso registrado em `platform.help_events` (migração `…061`, função `help_log_event`): busca sem resultado (termo mascarado, só o espaço, depois de 1,5 s sem digitar) e "isso ajudou?"; no painel admin, **Suporte > Uso da ajuda** mostra as buscas sem resultado (com quantos espaços) e os trechos que menos ajudam, dos últimos 30 dias. **Cadastrar pela busca (20/12/2026):** "novo aluno Maria Souza", "criar turma Judô Kids" ou "novo seminário de verão" mostram, acima dos resultados, um cartão "Cadastrar aluno" / "Criar turma" / "Criar evento" com "Abrir", que leva à tela e abre o cadastro já com o nome (`lib/support/help-actions.ts`, só no modelo de turmas e para quem pode criar). O nome vai pelo `sessionStorage` (`lib/form-prefill.ts`, vale 5 min e uma vez), nunca pela URL; a tela abre com `?new=1` (`hooks/use-open-from-link.ts`, o mesmo do atalho do ícone). Com o cartão, a busca não conta como "sem resultado" (o texto tem o nome de alguém). Artigo de Eventos escrito em 20/12/2026 (13 trechos, 5 com guia na tela; 155 trechos ao todo). **Problema e sugestão (24/10/2026):** a conversa tem um tipo (`platform.support_threads.kind`: `question`, `bug`, `suggestion`; migração `…060`). Pela base do painel de Ajuda ("Relatar problema", "Sugerir melhoria"; até 30/10/2026 ficavam também no menu do usuário) ou pelos botões da lista do Fale com a gente, a pessoa abre uma conversa de problema ou sugestão, que **não passa pelo assistente**: vai direto para a equipe (`waiting_us`), com a tela de origem e o código do erro, aviso por e-mail ("Novo problema relatado", "Nova sugestão") e uma mensagem de agradecimento no lugar da promessa de 2 dias úteis. No painel há selo de tipo e filtro por tipo na caixa de entrada. O problema relatado leva sozinho o contexto técnico (`support_threads.client_info`, migração `…062`): navegador, sistema, celular ou computador, perfil e versão do app, montado no servidor pelo User-Agent (`lib/support/client-info.ts`); aparece no card Contexto da conversa, no painel. **Relatar a partir do erro (24/10/2026):** o aviso de erro **inesperado** (o que traz "Código do erro: XXXXXXXX", só criado no `runAction` para exceção que não é `ApiError`) ganha o botão "Relatar problema" (`lib/toast.ts`, ligado no `SupportHost`); a tela de erro da página (`(app)/error.tsx`) também. Um toque abre a conversa de problema já com o código e a tela. Validação, regra de negócio, permissão e conflito são `ApiError`, não têm código e **nunca** levam o botão. Todo `toast` vem de `@/lib/toast`, nunca de `sonner` (teste confere). No painel, a conversa com código mostra o erro registrado (evento, mensagem, ocorrências e link para Saúde) para quem tem `health:view`. **Rastrear um relato no painel (25/10/2026):** a conversa de problema agora se liga ao que aconteceu. (1) Com código: o card mostra a **ocorrência exata** (tela, perfil, plano, versão e tempo da hora), não só o último erro agrupado. Sem código: o card **"Em volta do relato"** mostra os erros e as ações da pessoa de 30 min antes a 30 min depois. (2) **Linha do tempo da pessoa** em `/health/users/[userId]` (7 ou 30 dias): erros, ações da Auditoria do espaço e conversas, só com tipo e hora. As ações vêm da visão `platform.user_activity` (migração `…066`), que **não traz rótulo, resumo nem alterações** (a Auditoria tem nome de aluno nesses campos); a tabela `audit_logs` continua fechada ao painel (teste confere). Ação do sistema não entra. A tela do erro mostra, em cada ocorrência, a pessoa e a conversa que veio daquele código. (3) A limpeza das 20 ocorrências **nunca apaga a que uma conversa aponta** (migração `…065`), e o aviso por e-mail do problema leva a tela e o código do erro. (4) **Andamento do bug** (migração `…067`): novo (padrão), investigando, corrigido (com a versão, texto livre) e não reproduzi, na conversa e como selo na lista; **"Voltou"** quando o erro ligado ao relato acontece de novo depois de corrigido (conta feita na leitura, pelas ocorrências; avisa se voltou numa versão anterior à da correção, que pode ser deploy pendente). Só problema tem andamento; mudar de estado limpa versão e aviso; cada mudança fica na auditoria do painel (`support.bug_status`). (5) **Passos antes do erro ou do relato** (migração `…068`, doc 21): telas abertas e nomes de ações, que o app envia com o erro (ou o relato) e o painel mostra em ordem. Limites: o rastro tem só telas e ações do servidor (sem cliques soltos nem texto digitado), mais as ações da Auditoria na linha do tempo; ocorrência só existe para erro com sessão (login, rotina e webhook ficam sem pessoa).
**Imagem anexada e captura de tela foram avaliadas e deixadas de fora (24/10/2026):** aumentam a complexidade e levam dado de aluno que a máscara de texto não alcança (LGPD); se voltar, começar por anexo manual com aviso claro (bucket `attachments` já existe) e só depois captura com borrão dos campos `data-analytics-mask`. No painel: caixa de entrada com meta de 2 dias úteis, respostas prontas, nota interna, urgente, encerrar/reabrir, aviso por e-mail ao cliente e resumo diário (`/api/cron/digest`).

**Fase 2, Espaços.** Lista com filtros, ordenação e exportação (CSV) e a ficha do espaço em abas (resumo, assinatura, saúde, recebimentos online, suporte e notas, auditoria do painel, dados e LGPD). O painel lê só visões agregadas (`platform.space_stats`, `space_owners`, `space_activity`, `space_online_30d`) e colunas liberadas de `organizations` (sem chaves do parceiro de pagamentos).

**Fase 3, Planos e cortesia.** Funções do banco gravam plano, histórico, Auditoria do espaço e auditoria do painel na mesma transação: cortesia (com fim obrigatório; no fim volta ao Grátis pela troca agendada que já existe), encerrar cortesia, mais dias para pagar e voltar ao Grátis. Só quem tem `plans:grant`. O app dos clientes mostra a cortesia no histórico e deixa o dono assinar durante ela.

**Fase 4, Saúde.** Erros por código (com "erro conhecido"), rotinas, avisos do parceiro de pagamentos e visão dos recebimentos online. Busca pelo código que o cliente informa.

**Fase 5, Comunicados.** `platform.announcements` (público: todos, por plano, por área ou espaços escolhidos; início e fim; aviso, atenção ou urgente). O app dos clientes mostra no topo (`AnnouncementBanner`), cada pessoa dispensa o seu e o urgente não se dispensa. No painel: criar, editar, arquivar, prévia de quantos espaços recebem e contagem de dispensas. A regra de público é uma função só do banco (`platform.audience_matches`), usada pelo painel e pelo app. Começar vazio usa a hora do banco (o relógio do app pode diferir).

**Fase 6, Equipe e LGPD.**
- Convite de administradores (só `platform_owner`): o único módulo com a chave de serviço do Auth é `lib/server/auth-admin.ts` (`ADMIN_SERVICE_ROLE_KEY`, opcional; sem ela o convite e o "Excluir de vez" ficam desligados; desde 14/12/2026 ele também apaga do Storage os arquivos de um espaço excluído de vez). O convite cria o login sem senha, a linha "convidado" e manda um link de uso único; o aceite (`/accept`) confere o código só no envio da senha (para o programa de e-mail não gastar o link), vale só para quem está "convidado", define a senha, ativa e segue para o segundo fator. Sem e-mail configurado, o painel mostra o link uma vez. Mudar papel, desativar, reativar e reiniciar o 2FA têm confirmação e auditoria; ninguém mexe em si mesmo e o painel nunca fica sem proprietário ativo (regra em `lib/server/team.ts`).
- Pedidos do titular (`/privacy`): tipo, espaço, prazo de 15 dias, situação e o que foi feito (obrigatório para concluir ou recusar). A auditoria guarda só o tipo e o número, nunca nome nem e-mail do titular.
- Aba "Dados e LGPD" do espaço (só proprietário): exportar os dados do espaço em JSON (função `platform.export_space`: só tabelas de cadastro e operação, sem token, segredo, hash, senha nem chave) e inativar/reativar o espaço (`platform.set_space_status`). Espaço inativo: o app dos clientes derruba a sessão (`getCurrentUser`) e recusa as ações (`requireTenant`), e as rotinas diárias pulam o espaço. Nada é apagado.

**Fase 8, Visão de suporte.** Não é entrar no espaço: é uma visão **somente leitura**, com motivo e 30 minutos (`platform.support_access_sessions`), montada só de configuração e totais (plano, pessoas por perfil, alunos e matrículas por situação, turmas com lotação, planos de mensalidade, cobranças dos últimos 6 meses por total, recebimentos online por situação, termos aceitos pelo proprietário). Nenhum nome, telefone, e-mail ou CPF de aluno. Abrir registra na Auditoria do espaço (o dono vê "Suporte do GestaraHub abriu uma visão de suporte") e na do painel; só vale para quem abriu e termina ao encerrar ou expirar. Papéis: proprietário e suporte (`support:access`).

**Fase 7, Receita.** `/revenue`: receita mensal (anual dividido por 12, cortesia fora, preços de `@gestarahub/core/subscription-prices`), assinantes por plano, funil (criou espaço, cadastrou alunos, criou turmas, gerou cobranças, recebeu pelo app, paga plano), uso nos últimos 30 dias e movimento dos últimos 6 meses (novos, assinaram, subiram, reduziram, cancelaram, voltaram ao Grátis, pagamentos online e a taxa que fica com o GestaraHub). Só totais, por visões do banco (`…057`).

**Início** virou o painel de atenção: conversas esperando, erros de hoje, renovações atrasadas e pedidos LGPD, cada um leva à tela. O menu mostra o número de conversas esperando e de pedidos LGPD fora do prazo.

**Formulários (24/10, depois do teste do login).** Todos os formulários do painel usam React Hook Form + Zod, como o app dos clientes: erro por campo no navegador antes de enviar (`apps/admin/src/components/form`, hook `useActionForm`, schemas em `lib/form-schemas.ts`). A server action continua sendo a autoridade (valida de novo e grava), então as actions e os testes de banco não mudaram. Ficam sem RHF só os botões sem campo (reenviar convite, reiniciar 2FA, desativar/reativar pessoa, encerrar visão, arquivar) e o seletor de papel de uma linha da equipe.

**2FA dos usuários dos espaços.** Na aba "Dados e LGPD" do espaço o proprietário reinicia o 2FA de uma pessoa que perdeu o aplicativo e os códigos de recuperação (detalhes em [technical/17](17-verificacao-em-duas-etapas.md)); registra nos dois lugares e avisa a pessoa por e-mail.

**Recuperação do 2FA do painel.** Outro proprietário reinicia o 2FA de alguém pela tela Equipe (ninguém reinicia o próprio). Para o único proprietário que perdeu o aplicativo: `pnpm admin:reset-mfa -- --email ...` (`apps/admin/scripts/reset-mfa.mjs`), que exige acesso à infraestrutura, pede confirmação (`--yes` pula) e grava `admin.mfa_reset` na auditoria. Não há códigos de recuperação impressos.

**Decisões tomadas na construção (sem pergunta ao dono)**
- Cortesia reaproveita a troca agendada, sem mexer no motor de cobrança.
- Excluir espaço de vez **não foi feito**: só inativar (reversível). A exclusão definitiva pede um levantamento do que apagar (cascata das tabelas, logins do espaço, assinatura no parceiro) e fica nas pendências.
- Convite só pelo proprietário; o link do convite nunca é gravado nem registrado em log.
- Aviso urgente não pode ser dispensado; os outros, só pela pessoa que dispensa.

**Feito em 19/12/2026:** "Rodar de novo" nas rotinas (Saúde > Rotinas, só o proprietário, com confirmação e auditoria; função `platform.rerun_routine`, migração 134, que faz a mesma chamada do Supabase Cron com a URL e o segredo do Vault, e só aceita `cron.daily` e `cron.online-payments`); resumo diário de erros do web sem os "erros conhecidos" (migração 133, doc [21](21-registro-de-erros.md) §5); os parâmetros do suporte da seção 6.11; e o e2e do painel no CI (job `e2e-admin` em `.github/workflows/ci.yml`, nas mesmas regras do e2e completo do app: PR para a `main`, push na `main` e à mão).

**Ainda não feito** (também em [pendencias](../pendencias.md)): "sugerir resposta" por IA na caixa de entrada, imagens no chat, reenviar cobrança e cancelar assinatura no parceiro pelo painel, resposta por e-mail do cliente voltar para a conversa, WhatsApp como canal (fase 1C, depende de conta Meta) e exclusão definitiva de espaço. Os termos aceitos aparecem na aba Resumo do espaço (conferido em 07/12/2026); os botões de emergência e a liberação por espaço ficaram prontos em 07/12/2026 (seção 22).

## 18. Proposta (24/10/2026): lançar o suporte sem LLM

Status: Parcial (16/11/2026: sem `ANTHROPIC_API_KEY`, o "Fale com a gente" já abre direto como chamado para a equipe — `escalate` em `supportActions.ts` — e ajusta os textos em `support-sheet.tsx` sem mostrar "assistente indisponível"). Motivo do dono: lançar sem custo de IA, com resposta humana; o assistente com modelo pode voltar depois. A proposta separa dois pedaços.

**18.1 "Fale com a gente" vira chamado e dúvida geral (atendido por pessoa)**
- Sem chat com assistente: formulário curto com assunto (dúvida de uso, erro, cobrança, conta e plano, sugestão) e mensagem. Some a mensagem de "assistente indisponível".
- Expectativa clara ("respondemos em até X horas úteis", valor a definir) e o aviso por e-mail e a bolinha de não lido que já existem.
- O chamado leva sozinho a tela de origem, o plano e a data; a detecção de urgência por padrões (regra simples, sem IA) e a máscara de dados continuam.
- Painel: respostas prontas, SLA e urgência já existem e valem sem IA.

**18.2 Central de ajuda (assistente de uso sem LLM)**
- Botão "?" em toda tela do app, abrindo um painel de ajuda; a busca BM25 em `docs/ajuda` (`lib/support/help-search.ts`) já roda sem serviço externo.
- Sugestões por tela: 3 ou 4 dúvidas comuns da rota atual (os artigos já têm `route`), cada uma abrindo o artigo ou um passo a passo curto.
- Busca livre: mostra os trechos com link para a tela, sem resposta gerada.
- "Rever o tour desta tela" dentro do painel, para quem esqueceu o tour inicial.
- Fecho "Não achou? Abrir um chamado", já com o texto digitado na busca, para a equipe ver o que faltou nos artigos.
- Registrar no painel as buscas sem resultado (sem dado pessoal, só o termo mascarado) para orientar artigos novos.

**18.3 Custo e volta do LLM**
- Custo de IA zero: sem chave, cota nem orçamento. O trabalho real é o conteúdo: a ajuda vale o quanto os artigos forem bons.
- O código do assistente (`supportBot.ts`, `bot-rules.ts`) fica no repositório, desligado. Voltar com IA é uma camada entre a busca e o chamado, sem refazer a tela. Antes de religar, aplicar as travas discutidas em 24/10: recusa sem chamar o modelo quando não há trecho, filtro de entrada e de saída, conteúdo em tags, limite de tamanho, prompt caching, teto de saída menor e teste de ataques.

**18.4 Ordem sugerida**
1. Fale com a gente como formulário de chamado, sem bot.
2. Botão "?" com painel de ajuda (sugestões por tela, busca, "abrir chamado" com o texto levado).
3. Buscas sem resultado no painel.
4. Revisar os artigos das telas com mais dúvida.

**Em aberto:** prazo de resposta a prometer; se o "?" aparece em todas as telas ou só nas principais; se o app deve medir as buscas e telas com mais dúvida pelo PostHog (com o consentimento).

**18.5 Guia na tela ("Me mostre na tela"), feito em 24/10/2026**
- Cada seção de ação dos artigos de `docs/ajuda` pode ter um guia (`Guia:` e linhas `+ tipo "rótulo": texto`, formato em [docs/ajuda/README.md](../ajuda/README.md)). O índice (`pnpm help:build`) guarda os passos em `help-kb.generated.json`.
- No painel de Ajuda, o card com guia mostra o botão "Me mostre na tela"; as dúvidas da tela com guia vêm primeiro. Ao clicar, a ajuda fecha, o app leva à tela do guia (se preciso) e `GuidePanel` (`features/support/components/guide-panel.tsx`) mostra os passos num painel lateral. **Painel de passos (11/11/2026):** substituiu o balão com a tela escurecida, que mostrava passos de dentro de uma janela antes de ela abrir (a busca caía no "Nome" da lista atrás) e destacava só o título nos passos de texto. Agora: todos os passos à vista, os feitos marcados e clicáveis para voltar; contorno leve no alvo, sem escurecer; com janela aberta a busca fica só nela e, se a janela fecha no meio, o guia volta ao passo que a abriu; `texto` destaca o bloco (título e conteúdo abaixo) e o tipo novo `lista` destaca a lista para escolher um item. Formato dos passos em [docs/ajuda/README.md](../ajuda/README.md).
- O alvo é achado pelo **texto que a pessoa vê** (`guide-target.ts`, casamento puro em `lib/support/guide-match.ts`), sem `data-` obrigatório nos componentes (cards usam `data-slot="card"` ou `closest`), então qualquer tela ganha guia só escrevendo o artigo. Com janela ou gaveta aberta a busca começa por ela. O escuro não segura clique: a pessoa clica no sistema de verdade, e o passo segue sozinho no clique (botão, aba, menu, item) ou em "Próximo" (campo, texto, card). Se o elemento não aparece em 3,5 s, o balão avisa e deixa seguir.
- O balão fica fora do que a janela aberta entende como "fora" (eventos de ponteiro e foco não sobem) e sem `aria-hidden`, para não fechar a janela do passo nem sumir do leitor de tela.
- Teste `lib/support/__tests__/help-guides.test.ts`: a rota do guia é uma tela do app, 1 a 8 passos, texto até 160 caracteres e cada rótulo existe no código. Rótulo que mudou reprova o teste.
- **Passo de clique (30/10/2026, pedido do usuário):** botão, aba, menu e item seguem quando a pessoa clica no destaque, e não têm mais "Próximo" (seguir sem clicar deixava a janela fechada e o passo seguinte sem alvo). No lugar, "Fazer por mim" clica pela pessoa (`features/support/guide-press.ts`: a sequência `pointerdown`, `mousedown`, `pointerup`, `mouseup`, `click`, que abre menus e listas do Radix, abas e botões sem abrir duas vezes) e o guia segue pelo mesmo caminho do clique dela. Botão desligado avisa em vez de seguir. Alvo que não aparece: "Não achei isso na tela agora", com "Voltar" e "Pular este passo". Campo e texto seguem com "Próximo". e2e `e2e/guia-na-tela.spec.ts` (área `ajuda`).
- Eventos de uso (PostHog, com consentimento): `help_guide_started`, `help_guide_finished`, `help_guide_closed` (com o id do guia e o passo). O "Fazer por mim" conta como `help_guide_did_for_me`.
- Limites: o guia depende do texto da tela, então renomear botão exige ajustar o artigo (o teste avisa); passos em listas dinâmicas usam rótulos fixos vizinhos; o Esc fecha o guia (e a janela que estiver aberta).

## 19. Redesenho da interface do painel (25/10/2026)

Status: Feito. O painel passou a seguir os componentes e padrões do app dos clientes (docs/frontend/07), em vez de páginas com formulários soltos e tabelas cruas.

**Base (`apps/admin/src/components`)**
- Primitivos idênticos aos do web: `ui/*` (Button, Badge, Card, Select Radix, Dialog, AlertDialog, Sheet, DropdownMenu...) e `PageHeader` (título 2xl, botão primário no canto direito).
- `shared/list/*` (ListContainer, ListRow, ListSummaryBar, SearchInput, InitialsAvatar), `shared/stat-card.tsx` (StatCard/StatGrid, no máximo 4 por linha), `shared/segmented-links.tsx` (filtro por link com contagem), `shared/tab-links.tsx` (abas de detalhe), `shared/url-filters.tsx` (UrlSearch, UrlSelect, UrlClearFilters: filtros no endereço; as páginas continuam renderizadas no servidor), `shared/form-drawer.tsx` (FormDrawer, DrawerBody, DrawerFooter: formulário em gaveta, rodapé "Cancelar" e "Adicionar"/"Salvar"), `shared/confirm-submit.tsx` e `shared/confirm-action-dialog.tsx` (ação crítica sempre confirmada), `shared/empty-state.tsx`, `shared/back-link.tsx`, `shared/auth-card.tsx`, `shared/fact-list.tsx`, `shared/copy-code.tsx`.
- `useActionForm` ganhou `onSuccess` (fechar a gaveta e avisar por toast); `SelectField` virou o Radix do web.

**Telas**
- Cadastros saem de cima das listas e abrem em gaveta pelo botão do cabeçalho (Equipe, Respostas prontas, LGPD, anotações do espaço, ações do plano, exportação e inativação, visão de suporte).
- Listas com busca/filtro, contagem e linhas com avatar, selos e menu ⋮ (Início, Suporte, Espaços, Equipe, Saúde, Auditoria, Comunicados, LGPD); tabela só onde os dados são numéricos (catálogo de planos, receita).
- Ações críticas agora pedem confirmação (encerrar e reabrir conversa, arquivar comunicado, excluir resposta, mudar papel, desativar, reiniciar 2FA, ações do plano, encerrar visão de suporte).
- Telas de entrada com o visual do web (cartão centralizado, QR e chave do autenticador organizados, passos numerados).
- Bugs de texto e dado corrigidos: "O em aberto" na LGPD, "há 0 segundos", plano "Grátis" duplicado, UUID cru na Auditoria (agora o nome do espaço com link), origem "::1" (agora "Este computador"), status do parceiro em inglês.
- Decisões: comunicados novo e editar continuam páginas (a action faz `redirect`); o menu ⋮ de linha aciona gaveta e confirmação por gatilhos ocultos (testado em navegador).

**Testes (`apps/admin/e2e`, Playwright, `pnpm --filter @gestarahub/admin e2e`)**: porta 3101 com `.next-e2e`, um teste por vez, só quando pedido. `acesso.spec.ts` (validação do login, senha errada, autenticador, código errado, sair e entrar, cliente barrado, destino do login), `fluxos.spec.ts` (convidar e desativar, respostas prontas, comunicado, LGPD, conversa de suporte, filtros e abas de espaço, anotação e ações do plano, erro conhecido, papéis) e `telas.spec.ts` (todas as telas, desktop e celular: sem erro de console, sem 5xx, com título e sem rolagem horizontal, mais capturas em `test-results/telas`). Os dados de teste levam a marca "E2E" e são apagados no início e no fim.
- O cadastro do autenticador tenta de novo uma vez se o serviço de login falhar na primeira (a falha apareceu uma vez, não se repetiu).

## 20. Filtros e paginação das listas (25/10/2026)

Status: Feito. Toda lista do painel guarda busca, filtros e página no endereço (`?q=`, `?tier=`, `?page=`...): o link é compartilhável, o voltar do navegador funciona e a página segue renderizada no servidor. Trocar um filtro volta à página 1; "Limpar filtros" aparece quando há algum.

- **Regras comuns** (`lib/pagination.ts`, `lib/filter-input.ts`, `lib/list-filters.ts`, `lib/server/page-fetch.ts`): 25 por página; o total vem do banco (`count(*) over()` na mesma consulta); página além do fim mostra a última existente; a barra de resumo diz "Mostrando X a Y de N" e o `Pager` "Página N de M"; todo valor do endereço é validado no servidor (fora da lista vira "sem filtro", datas inválidas são ignoradas, busca limitada a 100 caracteres e sempre parâmetro do SQL, com `%`, `_` e `\` escapados).
- **Espaços:** total filtrado; a exportação CSV usa os mesmos filtros e a lista inteira.
- **Auditoria:** busca (ação em português, pessoa, motivo, espaço), pessoa, espaço (`?space=`), período (hoje, 7 e 30 dias) e datas "de" e "até" (dia de Brasília, inclusivas).
- **Equipe:** busca, papel e situação (sem paginação, a lista é curta).
- **LGPD:** 25 por página, busca (nome, e-mail, descrição, código do espaço) e tipo, além da situação.
- **Comunicados:** 25 por página, importância e público; os 4 cartões do topo agora são totais gerais; as contagens das abas de situação valem para o conjunto já filtrado por busca, importância e público.
- **Respostas prontas:** busca no título e no texto (50 por página).
- **Saúde:** total e páginas em erros e avisos; erros também por espaço (`?space=`) e busca pelo nome do espaço; rotinas por rotina, situação e período, paginadas; avisos por busca e período.
- **Suporte:** total, só urgentes, período da última mensagem e ordem (a fila de "precisam de resposta" mantém a regra de antes por padrão).
- **Planos:** concessões com tipo, busca pelo espaço e página própria (`?grants_*`).
- **Uso da ajuda:** período (7, 30 ou 90 dias) e busca nas buscas sem resultado, paginadas.
- **Testes:** `*.db.test.ts` (total, página 2, página além do fim, busca, filtros) e `e2e/filtros-a|b|c.spec.ts`; cada arquivo apaga os dados em massa que criou ao terminar.

## 21. Protocolo das conversas e linha clicável (25/10/2026)

Status: Feito.

- **Protocolo (`GH-1042`):** cada conversa do "Fale com a gente" tem um número sequencial legível (`platform.support_threads.number`, migração `20261025000063`, sequência a partir de 1001; as antigas foram numeradas na ordem de abertura). O `id` (uuid) segue sendo a chave. O formato e a leitura ficam em `@gestarahub/core/support-protocol` (`formatProtocol`, `parseProtocol`: aceita `GH-1042`, `gh1042`, `#1042` e `1042`).
- **No web:** aparece na lista de conversas e no cabeçalho da conversa (com botão de copiar), na mensagem de confirmação do encaminhamento e nos e-mails (assunto `[GH-1042]`). No painel: na lista de Suporte, no título da conversa e do navegador, nas conversas do espaço e nas ligadas a um erro, e no e-mail de resposta ao cliente. A busca do Suporte acha pelo protocolo.
- **Corrigido junto:** a aba "Suporte e notas" da ficha do espaço parecia sempre vazia (filtrava o código do espaço como texto de busca); agora `listThreads` tem o filtro `organizationId`.
- **Linha inteira clicável:** nas listas que levam a um detalhe, o link do título é esticado sobre a linha (`after:absolute after:inset-0`, linha `relative`) e o menu ⋮ da linha fica por cima (`ListRow` põe `relative z-10` nas ações). Vale em Suporte, Espaços, Comunicados, erros da Saúde, Planos (espaços por plano, cortesias e renovações) e nas conversas e erros da ficha do espaço. Fora: Auditoria, LGPD, Equipe e Respostas prontas (abrem gaveta ou não têm detalhe).
- **Testes:** `support.db.test.ts` (protocolo, busca, filtro por espaço), `e2e/protocolo.spec.ts` e `e2e/linhas.spec.ts`.

## 22. Configurações da plataforma: botões de emergência e liberação por espaço (07/12/2026)

Tela **Configurações** no grupo Plataforma do menu (`/settings`, permissão `settings:manage`, só o dono). Vale para todos os espaços em até 30 segundos, sem deploy.

**Decisão:** variáveis de ambiente continuam na Vercel. Segredo no banco aumentaria o estrago de um vazamento, algumas variáveis só valem no build (`NEXT_PUBLIC_*`, `ASAAS_API_URL`) e trocar chave ao vivo é arriscado. O painel guarda só interruptores (booleanos) e liberações, nunca segredo. Taxas e preços ficam no código, porque mexem nos Termos.

- **Botões de emergência** (booleanos em `platform.settings`, catálogo em `@gestarahub/contracts` `PLATFORM_SWITCHES`), cada um com confirmação e registro na Auditoria (`settings.switch_on`/`switch_off`):

| Interruptor | Onde trava (servidor) | Pausado |
| --- | --- | --- |
| Novas contas de recebimento | `setupSubaccountAction`; botão "Ativar conta de recebimento" | Botão travado e aviso "Ativação pausada por pouco tempo" |
| Cobrança online | `createOnlinePixPaymentAction`, `createOnlineLinkPaymentAction`, `createPublicChargePaymentAction` (página `/p/c`) | Pix e link novos recusados; pagamento registrado à mão |
| Saque e estorno pelo app | `requestSubaccountTransferAction`, `refundOnlinePaymentAction` | Recusados com aviso |
| WhatsApp oficial | `sendOfficial` (envio avulso e fila) | Mensagem fica "Falhou" com o motivo e reenvia pelo Histórico; o lembrete automático do dia conta como tratado |
| Inscrição em evento pelo link | `submitPublicEventSignup` | Página recusa inscrição nova |
| Cadastro de espaço novo | `requestSignupLink` e `createOwnerAccount` (e-mail e Google) | Sem espaço novo; convites da equipe seguem |

- **Sem conseguir ler o banco:** pausa o que custa ou move dinheiro (contas novas, saque e estorno) e segue o resto (`valueWhenUnreadable`).
- **Liberação por espaço** (`platform.feature_rollouts`): cada novidade grande tem o modo Ninguém, Só piloto ou Todos e a lista de espaços piloto (adicionar pelo id ou por um nome único; tirar). "Todos" pede confirmação. Primeira: `student_area` (área do aluno e do professor, em construção). No app, `featureEnabledFor("student_area", organizationId)`.
- **Leitura no app:** `services/server/platformSwitches.ts` chama `public.platform_switches()` (migração 113: devolve só os booleanos de `platform.settings` e as liberações) e guarda por 30 s em cada instância; mensagens de pausado em `SWITCH_OFF_MESSAGE`.
- **Aviso nas telas (07/12/2026):** pausa ligada vira um aviso âmbar com título e explicação (`PlatformPauseNotice`, textos únicos em `lib/platform-pause.ts`, os mesmos das mensagens de erro do servidor): o que parou, que é por pouco tempo, que volta sem a pessoa fazer nada e o que fazer enquanto isso, sem prometer minutos. Onde aparece: Recebimentos online (ativação, pagamento online e saques, com "Sacar via Pix" travado), Cobranças (pagamento online, e "Cobrar online" com o motivo "pausado por pouco tempo"), gaveta de estorno (botão travado), Comunicação (WhatsApp oficial), evento (no lugar do link de inscrição) e a página pública do evento (antes do formulário). A tela lê as pausas por `getPausedPlatformSwitchesAction` (`usePlatformPaused`, relê a cada minuto e ao voltar para a aba), então o aviso some sozinho quando a pausa acaba. Cadastro de espaço novo e a página pública da cobrança avisam ao enviar, com o texto novo.
- **Links da Meta (10/12/2026):** campo de texto "Pagamento do WhatsApp", com o modelo do link do cartão na Meta (`{waba_id}` vira a conta de cada espaço). Vazio volta ao padrão; só aceita https em `facebook.com`; a troca vai para a Auditoria (`settings.meta_billing_url`, antes e depois). A função `public.platform_switches()` (migração 118) passa a devolver também este texto, só por esta chave. Detalhes no doc technical/07 §1.6.
- **Mais links da Meta (10/12/2026, migração 120):** o card virou uma lista de links: "Pagamento do WhatsApp" (`{waba_id}`), "Faturamento na Meta" (`{waba_id}`, começa igual ao de pagamento, o único testado), "Verificação da empresa" (`{business_id}`, Central de segurança do portfólio) e "Modelos de mensagem" (`{waba_id}`, WhatsApp Manager, link "Ver situação na Meta" do aviso de modelos em análise em Comunicação > Mensagens). A lista mora em `PLATFORM_LINKS` (`@gestarahub/contracts`): link novo é uma entrada ali e uma linha em `platform.settings` com chave terminada em `_url`, que `platform_switches()` já devolve (texto, nunca outro). O app monta o link de cada espaço com `platformLinkFor` em `fetchHealth`; sem o id, abre a tela sem id (central de cobrança ou Central de segurança). Auditoria: `settings.platform_link`, com antes e depois.
- **Ofertas e textos (10/12/2026, migração 121):** dois cards novos. "Ofertas" liga o que está à venda: hoje só "Plano Scale à venda" (`subscription.scale_on_sale`, booleano, padrão fora da venda), que a tela de Planos, o checkout e a troca de plano leem no servidor (`platformFlagOn`), no lugar da antiga constante `SCALE_PLAN_ON_SALE`. "Contato e textos" edita o e-mail de suporte (`contact.support_email`), o Instagram (`contact.instagram_url`, só https do instagram.com) e a cota de respostas grátis da Meta (`whatsapp.meta_free_replies`). Catálogos em `PLATFORM_FLAGS` e `PLATFORM_TEXTS` (`@gestarahub/contracts`); `platform_switches()` devolve todos os textos em `texts` (a tabela nunca guarda segredo). O site e as páginas públicas recebem o contato pelo layout `(marketing)` (refaz a cada 5 minutos); a Conexão lê a cota por `getPlatformTextsAction`. O "Dúvidas?" dos e-mails segue `EMAIL_REPLY_TO` (a caixa que lê as respostas); só sem ele usa o padrão. Auditoria: `settings.flag` e `settings.platform_text`. Ficaram para depois, com desenho próprio: taxa da plataforma e preços dos planos (a prévia na tela e a cobrança precisam ler o mesmo valor).
- **Fora por ora:** e-mails automáticos (o envio de código e de senha não pode parar; separar antes), NFS-e (emitida pelo Asaas na assinatura), parâmetros da seção 6.11 e e-mails de aviso com a variável de ambiente como reserva.
- **Testes:** regra em `services/server/__tests__/platformSwitches.test.ts`; a tela não foi aberta (pede o segundo fator).

## 23. Mensagem da equipe (15/12/2026)

A equipe passa a **começar** uma conversa com o dono de um espaço (antes só respondia quando o cliente escrevia). Uso: agradecer, oferecer ajuda na configuração inicial, avisar algo pessoalmente.

- **Onde:** botão "Nova mensagem" na aba "Suporte e notas" do espaço, para quem tem `support:reply`. Some sem dono ativo e com o espaço em exclusão.
- **Para quem:** o dono já vem marcado; quem escreve pode marcar também os gerentes ativos com login (`lib/server/team-message.ts`). Só com o dono, o campo "Para" não aparece. Cada pessoa tem a própria conversa, com protocolo próprio, e recebe o próprio e-mail: um não vê a do outro. As conversas abrem todas juntas ou nenhuma, antes dos e-mails. Assunto de plano, pagamento ou cancelamento vai só ao dono (escolha de quem escreve). Os e-mails automáticos seguem só para o dono.
- **Formulário:** assunto e mensagem, com seletor "Usar um texto pronto" (os textos da aba "Mensagens da equipe" de Textos prontos, §24). `{nome}` vira o primeiro nome de quem recebe e `{espaço}` (ou `{espaco}`) o nome do espaço no envio.
- **O que acontece:** abre uma conversa do suporte (dúvida, já "aguardando o cliente", tela de origem `team_message`, mostrada como "Aberta pela equipe") com a mensagem como primeira resposta nossa. O dono vê a conversa não lida em "Fale com a gente" e responde por lá; as respostas seguintes saem pela tela da conversa, como qualquer outra.
- **E-mail:** família 4 de `@gestarahub/core/email-layouts` (`renderTeamMessageEmail`): carta com a barra e a marca, texto corrido (linha em branco separa parágrafos), assinatura de quem escreveu com "Equipe GestaraHub", como responder e o protocolo no rodapé. Remetente "Nome · GestaraHub" com o e-mail de suporte das Configurações (`contact.support_email`), que também é o endereço de resposta. Se o SES recusar, a conversa fica aberta e o painel avisa que o e-mail não saiu.
- **Auditoria:** `support.team_message` ("Enviou uma mensagem da equipe"), uma linha por pessoa, com a conversa e se o e-mail saiu.
- **Banco (migração 126):** `platform.space_owners` ganha `owner_user_id` (o `public.users.id` do dono, o mesmo do "Fale com a gente") e `platform_app` passa a usar a sequência do protocolo das conversas.
- **Limite:** comunicação de serviço, um espaço por vez. Não é disparo em massa nem marketing (isso é Comunicados, §6.9).
- **Testes:** layout e variáveis em `packages/core/test/email-layouts.test.ts`; gravação com o papel `platform_app` e leitura pelo `support_list_threads` conferidas no banco local; destinatários, conversas e e-mails em `lib/server/team-message.db.test.ts` (envio simulado). A tela não foi aberta (pede o segundo fator) e os testes de banco do painel não rodaram (mandam e-mail de verdade).

## 24. Textos prontos (15/12/2026)

Tela própria no menu, em Operação ("Textos prontos", `/ready-texts`, para quem tem `support:reply`), no lugar de "Respostas prontas" dentro do Suporte (`/support/macros` leva para a aba nova).

- **Duas abas:** "Mensagens da equipe" (título, assunto e texto; aparecem no "Usar um texto pronto" da §23) e "Respostas do suporte" (título e texto; aparecem no "Inserir resposta pronta" de cada conversa).
- **Padrões travados:** a migração 127 cria 5 textos de mensagem da equipe (boas-vindas a quem não começou, primeiros passos depois da primeira turma, sentimos sua falta, ajuda com o pagamento online, pedido de opinião) e 3 respostas (recebemos e estamos vendo, resolvido, precisamos de mais detalhes). Têm o selo "Padrão", só se veem e duplicam. O banco recusa editar, excluir ou criar padrão pelo `platform_app` (gatilho `guard_default_ready_texts`); só migração muda um padrão.
- **Textos da equipe:** criar, editar, duplicar e excluir (com confirmação), na Auditoria como `support.macro_create/update/duplicate/delete`. "Duplicar" cria "Título (cópia)", editável, também a partir de um padrão.
- **Prévia:** o formulário mostra ao lado o e-mail como sai (família 4 para a mensagem da equipe, família 2 para a resposta), com dados de exemplo.
- **Variáveis:** `{nome}` e `{espaço}` (ou `{espaco}`) valem nos dois tipos. A resposta do suporte passou a trocá-las no envio; antes a documentação dizia que trocava, mas o texto saía com as chaves.
- **Banco (migração 127):** `platform.support_macros` ganha `kind` (`support_reply` ou `team_message`), `subject`, `is_default` e `default_key` (único, para a migração não duplicar padrões).
- **Testes:** o teste de banco do Suporte cobre criar, editar, duplicar, excluir e a trava dos padrões, mas não rodou (os testes de banco do painel mandam e-mail de verdade); as mesmas consultas foram conferidas no banco local com o papel `platform_app`. A tela não foi aberta (pede o segundo fator).

## 25. Bloquear e excluir por abuso (22/12/2026)

Veio das contas de e-mail temporário de 21/12/2026, que criaram espaços só para testar o servidor. Fica em **Espaço → Dados e LGPD → Acesso ao espaço**, só para o proprietário do painel (`lgpd:manage`), sempre com motivo e confirmação.

- **"Inativar" continua** para a pausa comum (o cliente pediu, não pagou): quem está logado é recusado na próxima ação e nada mais muda.
- **"Bloquear por abuso"** (`platform.block_space_for_abuse`): inativa o espaço, marca `abuse_blocked_at`, encerra as sessões, os aparelhos lembrados e as provas do segundo fator de todos do espaço, cancela os convites em aberto e registra nas duas auditorias (`space.block_abuse`). O cadastro do app recusa espaço novo com o e-mail dessas pessoas (`public.email_blocked_for_abuse`, em `requestSignupLink`), com uma mensagem neutra que manda falar com o suporte.
- **"Agendar exclusão"** (`platform.schedule_abuse_purge`): só para espaço bloqueado; marca `abuse_purge_after` para daqui a 7 dias, prazo para guardar a Auditoria como prova. O dono não consegue desfazer (o espaço segue inativo).
- **"Excluir de vez"** aparece depois dos 7 dias e usa `platform.purge_abusive_space`, que passa o espaço para a exclusão agendada vencida e chama o mesmo `platform.purge_space` do pedido do dono (mesmas tabelas, arquivos e logins). O cartão de exclusões do Início conta também essas.
- **"Reativar"** desfaz tudo: tira a marca de abuso e a data da exclusão (`platform.set_space_status`).
- **Na tela:** o Resumo mostra o cartão "Bloqueado por abuso" com a data da exclusão.
- **Limite:** depois da exclusão de vez as linhas de `users` saem, e a trava do e-mail no cadastro acaba junto; o que sobra é a lista de e-mail temporário (doc `technical/21` §3).
- **Banco:** migração 137. **Testes:** `spaces/[id]/abuse.db.test.ts` (bloquear, convites, e-mail barrado, 7 dias, exclusão, reativar, suporte sem permissão).

## 26. Tela Segurança e aba Atividade (22/12/2026)

Para achar um ataque rápido sem juntar Saúde, Auditoria e E-mails à mão.

- **Eventos de segurança** (`public.security_events`, migração 138, 6 meses desde a migração 144): o app grava pedido recusado (403), arquivo recusado (415), cadastro barrado (captcha, e-mail temporário, e-mail de espaço bloqueado), limite estourado (só o prefixo da chave), cadastro e entrada. Gravador: `apps/web/src/lib/security/security-events.ts`, no máximo 300 eventos por pessoa ou conexão a cada 10 minutos.
- **Marca do IP:** HMAC do endereço com `SECURITY_IP_SECRET` (sem ela, a chave de serviço do Supabase), 16 caracteres. O endereço não é guardado aqui nem aparece no painel; a marca só agrupa contas da mesma conexão. O IP dos acessos fica à parte, em `access_logs` (doc technical/21, "Registros de acesso"). Entra na Política de Privacidade no próximo lote (`docs/pendencias.md`, Jurídico).
- **Tela Segurança** (`/security`, `security:view`: proprietário e suporte): período (24 h, 7 ou 30 dias), quatro números (cadastros, recusas, arquivos recusados, limites), e as abas "Quem mais foi recusado" (pessoa e espaço, ações mais chamadas, conexões), "Cadastros recentes" (suspeitos, recusas, conexão do cadastro), "Mesma conexão" (marca em mais de um espaço) e "Eventos" (filtros por tipo, espaço e conexão). "Bloquear" direto da linha para o proprietário (`lgpd:manage`).
- **Aba Atividade do espaço:** cadastro e entradas, recusas, ações da Auditoria, erros, e-mails e conversas de todas as pessoas, numa linha do tempo (24 h, 7 ou 30 dias), em `lib/server/activity.ts` (`spaceTimeline`).
- **Testes:** `apps/web/src/services/server/__tests__/securityEvents.db.test.ts` e `apps/admin/src/app/(panel)/security/security.db.test.ts`.
