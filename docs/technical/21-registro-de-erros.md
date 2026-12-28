# 21. Registro de erros

Data: 2026-10-23. Status: feito (migração 47).

## 1. Decisão

Os erros ficam no nosso banco (`error_logs`), sem serviço externo: nada a contratar, os dados não saem da nossa infraestrutura (LGPD) e a busca é por SQL, por espaço, usuário ou código. Toda linha também sai no log da Vercel: o banco é a cópia pesquisável, não a única (quando o erro é o próprio banco fora do ar, a gravação lá falha).

Fica para depois, só se precisar: um serviço de rastreio (Sentry) para ler erros do navegador com o código-fonte original (aqui chegam com o código minificado), e um *log drain* da Vercel para guardar todos os logs, não só os erros.

## 2. Como usar no código

Uma porta só, no servidor e no navegador (`@/lib/log`). **Não usar `console.error`/`console.warn` para erro.**

```ts
import { logError, logWarn, reportError } from "@/lib/log";

logError("[billing] Cobrança não gravada:", err);            // mesma forma do console.error
logWarn("[asaas] Resposta inesperada:", status, body);       // nível aviso
const code = await reportError("cron.daily.mensalidades", err, { source: "cron", organizationId });
```

- `"[evento] texto"`: o que vem entre colchetes vira o evento (onde aconteceu).
- `reportError` devolve o **código do erro** (8 letras e números, como `K7Q2M9XD`) e aceita espaço, origem e contexto. Use quando quem chama sabe o espaço (rotinas) ou precisa mostrar o código.
- Registrar nunca lança nem derruba a operação.
- Continuam no console, de propósito: o conflito de gravação (a ação tenta de novo; é o funcionamento normal), o log de tempo das ações lentas (doc 19) e o link de cadastro/nova senha sem credenciais AWS SES (desenvolvimento).

## 3. O que acontece com um erro

| Onde | O que é registrado |
| --- | --- |
| Ação do servidor (`runAction`) | Erro inesperado (não é regra de negócio) com o método (`turmas.markAttendance`), espaço e usuário da sessão. A mensagem ao usuário leva **"Código do erro: K7Q2M9XD."** |
| Rota, página ou ação que estourou (`onRequestError`) | Erro com a rota e o método HTTP |
| Rotinas (diária, de hora em hora, parabéns) | Origem `cron`, com o espaço que falhou |
| Webhook do Asaas | Origem `webhook` |
| Navegador | Telas de erro (mostram o código), erro sem tratamento e promessa rejeitada. Só de quem está logado; espaço e usuário saem da sessão, nunca do que o navegador manda. Limite de 30 por usuário a cada 10 minutos, e o mesmo erro sai no máximo uma vez por minuto de cada navegador |
| Os ~150 `logError`/`logWarn` do código | Com o espaço e o usuário da requisição, quando houver sessão |

**Conferido no navegador (23/10/2026):** ação com falha forçada mostrou "Código do erro: …" no aviso e gravou a linha com o mesmo código, o método, o espaço e o usuário da sessão; erro forçado na tela mostrou o código na tela de erro e gravou como `browser.render`, com a tela e o espaço da sessão (as duas tentativas de renderização do React somaram na mesma linha). A conferência achou que o destino ligado no `instrumentation.ts` não chegava às ações (o Next compila o `instrumentation.ts` num pacote separado, com outra cópia do módulo): destino e escopo ficam no objeto global do processo.

**Avisos do navegador ignorados:** "ResizeObserver loop…" (o navegador adiando uma medida, benigno) e "Script error." (erro sem detalhes de script de outro domínio) chegam como erro da página e não são defeito; o ouvinte de erros sem tratamento não os registra (os e2e pegaram: eles falham com qualquer erro no console).

**Conteúdo de ação montado por robô vira aviso (15/12/2026):** robôs copiam o id da ação do cadastro do código público da página inicial e mandam o conteúdo de teste da falha "React2Shell" (partes fora de ordem). O React, já corrigido, recusa antes de rodar o nosso código ("Invalid forward reference.", "Invalid reference."). Sem o cookie da sessão, o `onRequestError` grava um **aviso numa linha só** (evento `security.action_payload`, "Pedido de ação montado à mão recusado (sem login).", sem pilha), com a tela, o navegador e a mensagem do React no contexto, sem IP (`lib/log/rejected-action-payload.ts`). O contador de vezes mostra um pico de tentativas; aviso não dispara o alerta imediato, só entra no resumo diário. Com sessão, o mesmo erro pode ser defeito de verdade e continua como erro. Um visitante de verdade não gera esse envio em `/`: o cadastro manda só nome e e-mail, em texto simples.

**Quatro brechas fechadas (22/12/2026):**
- **Limite de tentativas com o banco fora:** `checkRateLimit` ganhou `failClosed`. Entrada, cadastro, senha, troca de e-mail, códigos, autorização do menor, inscrição de evento, fatura e dicas recusam quando o contador não responde; os contadores internos (registro de erro, Auditoria, suporte) seguem deixando passar.
- **Link da autorização do responsável:** era `/consent/minor/<id do aluno>`, sem prazo. Agora `<aluno>.<prazo>.<assinatura>` (`lib/security/minor-consent-token.ts`, HMAC com `PUBLIC_LINK_SECRET` ou a chave de serviço), válido 30 dias e pedido ao servidor na hora de enviar (`getMinorConsentLinkAction`, só aluno do próprio espaço com a autorização pendente). Link vencido mostra "Este link venceu"; o id sozinho não abre. Na tela, `sendMinorConsentLink` (`features/clients`) abre a aba do WhatsApp no clique e a preenche quando o link chega.
- **Token do webhook do Asaas por subconta:** cada subconta recebe o próprio token (HMAC do `ASAAS_WEBHOOK_SECRET` com o espaço) e a URL com `?space=<espaço>`; a rota confere o token daquele espaço. A conta principal segue com o segredo puro. As subcontas se recadastram sozinhas na próxima leitura do espaço (a impressão do webhook mudou).
- **Armazenamento:** a política que deixava a sessão da pessoa gravar e ler o bucket `attachments` direto saiu (migração 139); só o servidor mexe no bucket. Teto de 1 GB de arquivos por espaço (`ATTACHMENTS_QUOTA_MB`, soma por `organization_attachments_bytes`).

**Pedido recusado de propósito não é erro (21/12/2026):** ação que lança sessão vencida (401) ou sem permissão (403) chega ao `onRequestError` como o ApiError ou como Error com o JSON na mensagem; `lib/log/denied-request.ts` reconhece os dois e não grava nada, porque o servidor fez o que devia. Na mesma revisão: a rota de anexos responde 400/415 sem registrar quando o envio não é `multipart/form-data`, o tipo não está entre os que o armazenamento guarda (JPG, PNG, WebP, GIF, PDF; `STORED_FILE_TYPES`) ou os primeiros bytes não batem com o tipo declarado (`contentMatchesType`); e o envio do suporte sem texto vira "Escreva a mensagem." em vez de quebrar. Veio de uma sequência de chamadas montadas à mão por contas de e-mail descartável em 21/12/2026, que também achou o dono podendo se inativar pela ação chamada direto (agora `statusChangeBlocked` em `services/users/userActionsShared.ts`: ninguém muda o próprio perfil ou situação, e o espaço não fica sem proprietário ativo).

**Arquivo enviado e e-mail temporário (22/12/2026):**

- **Imagem:** a rota de anexos regrava toda imagem com `sharp` (`services/attachments/sanitizeUpload.ts`). Some o GPS e os dados do aparelho, some o conteúdo colado depois da imagem, o lado maior fica em até 3000 px e imagem com mais de 50 milhões de pixels é recusada.
- **PDF:** recusado quando tem conteúdo ativo (`/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/RichMedia`, `/XFA`, `/SubmitForm`, `/ImportData`), também escondido em parte compactada ou com o nome escapado; descompactar mais de 64 MB recusa. PDF com senha passa (não dá para ler por dentro).
- **Envio:** 60 arquivos por hora por pessoa; nome guardado sem caminho, com a extensão do tipo final.
- **Download:** comprovante e anexo de lançamento só para quem vê cobranças ou o financeiro; quem não vê abre só a arte do certificado. Imagem abre isolada (`Content-Security-Policy: sandbox`; o PDF fica de fora porque o leitor do Chrome não abre com sandbox), `Cross-Origin-Resource-Policy: same-origin` e nome com acento em `filename*`.
- **E-mail temporário:** recusado no cadastro, na troca de e-mail e nos convites (`lib/security/disposable-email.ts`). Duas camadas: a lista aberta `disposable-email-domains` (cerca de 120 mil domínios, com subdomínios) e, só na Vercel, o servidor de e-mail (MX) do domínio, que pega domínio novo de serviço conhecido e domínio que não recebe e-mail. Falha de DNS deixa passar. O painel marca "E-mail temporário" no espaço cujo dono já se cadastrou assim. Atualizar a lista: subir a versão do pacote nos dois apps.

**Contra abuso: captcha, recusas em série e suspeitos (22/12/2026):**

- **Captcha no cadastro:** Cloudflare Turnstile invisível, ação `signup`, nos dois lugares que pedem o link de cadastro (página inicial e link vencido no login): `components/shared/captcha.tsx` e `lib/security/turnstile.ts`, no fluxo da Cloudflare para widget existente. Site key pública em `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (`0x4AAAAAAG7amjF4S3oMnjzf`); segredo em `TURNSTILE_SECRET` (só na Vercel); `TURNSTILE_HOSTNAMES` com os domínios aceitos (produção: `gestarahub.com.br`, sem localhost). Só o servidor chama o siteverify, com o IP; aceita só `success`, ação `signup` e domínio da lista. Sem `TURNSTILE_SECRET`, desligado; com ele, qualquer falha recusa (Cloudflare fora do ar, ação ou domínio diferente, lista de domínios vazia). CSP libera `challenges.cloudflare.com`.
- **Recusas em série:** cada 403 (permissão, Termos) e 415 (arquivo recusado) conta por pessoa (`lib/security/denied-alert.ts`, ligado em `instrumentation.ts`). Passou de 30 em 10 minutos: aviso `security.denied_burst` no registro e e-mail para `ERROR_DIGEST_EMAIL`, no máximo um por pessoa por hora. Sessão vencida (401) não conta.
- **Suspeitos no painel:** a lista de Espaços marca "Suspeito" com o motivo (dono com e-mail temporário, Termos não aceitos uma hora depois do cadastro, recusas em série nas últimas 24 h) e tem o filtro "Suspeitos de abuso"; a ficha mostra o cartão "Suspeito de abuso". Bloqueado por abuso sai da lista.

**Escopo da requisição:** `runAction` abre um escopo e `requireTenant` anota nele o espaço e o usuário. Qualquer `logError` dentro da ação grava com o espaço certo, sem passar contexto de mão em mão (`lib/log/server-sink.ts`, `AsyncLocalStorage`). Ligado no `instrumentation.ts`.

## 4. A tabela `error_logs`

- **Agrupada por impressão digital:** evento + mensagem sem ids e números + o local no código. O mesmo erro vira uma linha por espaço, com `count`, `first_seen`, `last_seen`, o último `last_reference` (código) e o último usuário. Um erro em laço não gera milhares de linhas.
- **Mascarada antes de gravar** (`lib/log/mask.ts`): CPF, CNPJ, telefone, e-mail, token, JWT, chave do Asaas e da AWS (`AKIA...`), senha; em objetos, chaves como `password`, `token`, `cpf`, `authorization` viram `[oculto]`. Mascarar demais é aceitável; de menos, não.
- **Acesso:** só o servidor (chave de serviço). RLS ligado e sem políticas para a sessão.
- **Retenção:** 120 dias sem acontecer de novo (`error-logs-prune-daily`, pg_cron, 03:40 de Brasília).

## 5. Resumo diário por e-mail

Na rotina diária: os erros **novos ou que voltaram** nas últimas 24 horas (no máximo 30 no corpo, mais o total), com contagem, origem, evento, espaço e código. Vai para `ERROR_DIGEST_EMAIL` (vazio = não envia). Cada erro sai uma vez; se acontecer de novo depois do aviso, entra no próximo resumo. Desde 19/12/2026, erro marcado como **conhecido** no painel (Saúde > Erros) fica fora do resumo: o servidor do app lê as impressões digitais pela função `public.known_error_fingerprints()` (migração 133; o schema `platform` não sai pela API).

## 5.1. O que cada erro guarda (25/10/2026)

- **Pilha:** até 8.000 caracteres, mascarada (antes era cortada em 2.000, e os quadros do app costumam vir depois dos do framework).
- **Contexto automático** em todo erro de ação de servidor: `route` (tela de onde saiu, pelo `Referer`, anotada em `requireTenant`), `profile` e `plan` da sessão, `ms` (tempo da requisição até o erro) e, em todo erro de servidor, `release` (7 primeiros caracteres do commit, `VERCEL_GIT_COMMIT_SHA`). O que quem chamou passa em `context` vale mais.
- **Detalhe do banco:** `dbError("onde", error)` de `@/lib/log` no lugar de `new Error(\`onde: ${error.message}\`)`: a causa leva `code`, `details` e `hint` do Postgres/Supabase. O código fica **dentro da causa**, nunca como `code` do `Error`, porque `isApiError` só olha `code` e `message` e passaria o erro por regra de negócio (sem registro). Resposta de API de fora: passe o status e o corpo ao `logError` (o do aviso de chamado do suporte agora faz isso).
- **Histórico:** `public.error_occurrences` (migração `…064`) guarda as 20 ocorrências mais recentes de cada erro, cada uma com o seu código, mensagem e contexto da hora. `error_logs` segue uma linha por erro (a última sobrescreve); a busca por código (painel) olha as ocorrências, então o código que o cliente viu continua achando o erro depois que ele se repete. As ocorrências somem junto com o erro (120 dias).
- **Painel:** a tela do erro mostra os quadros do app primeiro (framework e Node recolhidos), o contexto com rótulos (Tela, Perfil, Plano, Versão do app, Tempo, Código do banco, Detalhe, Dica) e a lista das últimas ocorrências.

- **Rastreio por pessoa e relato (25/10/2026, doc 26):** `error_occurrences.user_id` alimenta a linha do tempo da pessoa no painel (`/health/users/[userId]`); a ocorrência cujo código está numa conversa de suporte não é apagada pelo limite de 20; o andamento do bug (`support_threads.bug_status`, `fixed_in`, `fixed_at`) compara com as ocorrências para avisar quando o erro volta.

Decidido em 25/10: **source maps de produção ficam de fora por ora.** O build mostrou que o servidor gera os mapas, mas eles não entram no pacote do deploy (0 `.map` no rastreio de arquivos) e a nossa pilha gravada não é traduzida sozinha; além disso, a máscara de "token" apaga nomes de arquivo de 40 ou mais caracteres na pilha (`chunks/[token]._.js`), o que já atrapalha hoje. Se voltar: ajustar a máscara nos quadros, traduzir pelo `.map` ao lado do arquivo (`module.SourceMap`, validado) e incluir os `.map` no `outputFileTracingIncludes` (conferir num preview na Vercel).

- **Rastro de passos (25/10/2026):** o navegador guarda na memória da aba os últimos 30 passos (`lib/breadcrumbs.ts`): telas abertas (caminho com ids trocados por `:id`, anotadas pelo `CrumbTracker`) e o **nome fixo** de cada ação do servidor, com erro ou sem (o `runAction` devolve `event` no resultado e o `unwrap` anota). **Nunca** texto digitado, valor de campo nem rótulo de botão. Os passos (até 20, tempo em segundos antes do envio) vão em três casos: (1) erro de ação com código: o `unwrap` manda `attachBreadcrumbsAction` e a função `error_attach_breadcrumbs` completa a ocorrência (mesma pessoa e espaço, uma vez só); (2) erro do navegador: vão no contexto; (3) relato de problema: `support_threads.breadcrumbs`. O servidor mascara e limita tudo (`sanitizeCrumbs`). No painel: card "Passos antes do erro" na tela do erro e "Passos antes do relato" na conversa (migração `…068`).
- **Máscara da pilha:** `maskStack` não aplica a regra de token longo às linhas de quadro (antes o nome do arquivo do pacote virava `[token]`); chave de formato conhecido ainda sai.

Falta: nada do levantamento de 25/10, além dos source maps (decididos fora acima). Cliques e navegação fora das telas e ações do servidor não entram no rastro.

## 6. Como investigar

- **Usuário mandou um código:**
  ```sql
  select e.* from error_logs e join error_occurrences o on o.error_id = e.id where o.reference = 'K7Q2M9XD';
  ```
  (`last_reference` só guarda o último código; as ocorrências guardam os 20 mais recentes.)
  O mesmo código está na linha JSON do log da Vercel (campo `reference`), com a pilha.
- **Erros de um espaço:** `select event, message, count, last_seen from error_logs where organization_id = '<id>' order by last_seen desc;`
- **O que mais acontece:** `select event, message, sum(count) from error_logs where last_seen > now() - interval '7 days' group by 1, 2 order by 3 desc;`
- **Vercel:** aba Logs do projeto (retenção curta, conforme o plano); em produção cada erro é uma linha JSON (`level`, `event`, `message`, `reference`, `organizationId`, `context`, `stack`).
- **Supabase:** Logs do painel (API, Postgres, Auth), rotinas agendadas em `cron.job_run_details`, consultas lentas em *Query Performance*.

## 7. Testes

- `lib/log/__tests__/log.test.ts`: máscara, impressão digital, a porta única e o destino que falha; pilha longa, `dbError` (causa com código, sem `code` próprio) e versão do app.
- `services/server/__tests__/errorLogs.db.test.ts`: ação com erro (código na mensagem, espaço e usuário da sessão, o mesmo erro soma), erro de regra fora do registro, navegador sem sessão (não grava) e com sessão (espaço da sessão, mascarado), resumo diário; uma ocorrência por código com o contexto da hora (perfil, plano, tempo, causa do banco) e o teto de 20.

**Ligação com a Auditoria (23/10/2026, doc 23):** quando uma tarefa em segundo plano falha num espaço, a Auditoria ganha uma linha "falhou" com o mesmo código (`audit_logs.error_reference`), e as execuções e os avisos do Asaas guardam os códigos (`job_runs.error_references`, `webhook_events.error_reference`).

## Registros de acesso e auditoria protegida (28/12/2026)

Data: 28/12/2026 · Status: no código, ainda não publicado · Código: migração 144, `lib/security/access-log.ts`, `lib/security/request-ip.ts` · Testes: `accessLogs.db.test.ts`

**Por quê:** a Política de Privacidade diz que os registros de acesso ficam 6 meses com IP, data e hora (Marco Civil, art. 15). O sistema só tinha a marca do IP em `security_events`, por 90 dias.

- **`public.access_logs`:** pessoa, espaço, IP, data e hora. Entrada e cadastro gravam sempre; o uso do app (`requireTenant`), uma vez por pessoa, IP e hora, porque a sessão dura dias sem nova entrada. A gravação acontece depois da resposta e nunca a derruba.
- **Quem lê:** só quem administra o banco, para atender ordem judicial. O servidor do app só acrescenta (`record_access`) e o painel não tem acesso. O IP não vai para log.
- **Prazo:** 6 meses, limpeza diária `access-logs-prune-daily` (04:00 de Brasília). `security_events` também passou para 6 meses. Registro já apagado não volta: os 6 meses completos se formam a partir da publicação.
- **Sem chave estrangeira:** apagar a pessoa ou o espaço não apaga o registro antes do prazo.
- **Auditoria dos espaços (`public.audit_logs`):** gatilho recusa editar, apagar e esvaziar, até para a chave de serviço, como em `platform.audit_logs`. Exceção: apagar a linha do próprio espaço (cadastro recusado no início) leva a auditoria junto. "Excluir de vez" mantém a linha do espaço e a auditoria.
- **Limite:** quem administra o banco ainda pode desligar o gatilho. Só uma cópia fora do banco resolve isso (não feita).
