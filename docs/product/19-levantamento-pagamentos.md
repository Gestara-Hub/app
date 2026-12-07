# 19 — Levantamento: pagamentos

> Ver também (cobrança): [Regras das mensalidades e cobranças](15-regras-de-cobranca.md) · [Novas formas de cobrança](20-plano-novas-formas-de-cobranca.md) · [Motor de cobrança](../technical/02-motor-de-cobranca.md) · [Pagamento online](../technical/25-pagamento-online.md) · [Financeiro do espaço](../technical/05-modulo-financeiro.md).

> **Status:** Atualizado em 19/10/2026. **Decisão tomada:** Provedor escolhido = **Asaas**. Preços do Pro (R$ 79,90/mês e R$ 799/ano) e Scale (R$ 199/mês e R$ 1.990/ano) aprovados. Pagamento online liberado para todos (inclusive no Grátis) com taxas transacionais via split nativo.
> Base: modelo de negócio em [13-modelo-de-negocio.md](13-modelo-de-negocio.md); pagamento online em [../technical/25-pagamento-online.md](../technical/25-pagamento-online.md); WhatsApp em [../technical/07-integracao-whatsapp.md](../technical/07-integracao-whatsapp.md).

## 1. Os três fluxos de dinheiro

| # | Quem paga | Quem recebe | O quê | Definição (19/10/2026) |
|---|---|---|---|---|
| 1 | Espaço | GestaraHub | Assinatura do plano (Pro: R$ 79,90/mês ou R$ 799/ano; Scale: R$ 199/mês ou R$ 1.990/ano) | Asaas (Assinatura por Pix Automático, Pix ou Cartão) |
| 2 | GestaraHub | Meta (ou parceiro) | Mensagens do WhatsApp oficial | Desde 17/11/2026, o espaço paga a Meta direto pela própria conta do WhatsApp; sem franquia (doc `technical/07` §1.5) |
| 3 | Aluno | Espaço (com taxa do GestaraHub) | Mensalidade online: Pix, link, Pix Automático | Asaas (Subconta da academia com split automático na liquidação) |

## 2. Fluxo 1: assinatura do GestaraHub

### Decisões (19/10/2026)
- **Preço:**
  - **Pro:** **R$ 79,90 / mês** ou **R$ 799,00 / ano** (desconto de ~2 meses, R$ 66,58/mês).
  - **Scale:** **R$ 199,00 / mês** ou **R$ 1.990,00 / ano**.
- **Formas de pagamento:** Cartão recorrente, Pix e Pix Automático.
- **Falta de pagamento:** Prazo de carência (ex: 5 dias) e depois reverte ao Grátis **sem perder nenhum dado de alunos, histórico ou turmas** (apenas os recursos Pro — como envio automático de WhatsApp e taxas reduzidas — ficam bloqueados).
- **Conta Master:** Aberta no Asaas com CNPJ ME do fundador (categoria: Software / Licenciamento).

## 3. Fluxo 2: mensagens do WhatsApp oficial

### Como a Meta cobra (a confirmar na tabela oficial)
- Por **mensagem enviada pela empresa**, com preço por **categoria**: utilidade (lembrete de cobrança, mais barata), marketing (parabéns, "Sentimos sua falta", mais cara), autenticação.
- Responder o aluno em até 24 horas depois que ele escreve é gratuito.
- A Meta anunciou cobrança **em reais** para contas do Brasil em 2026. Fontes de terceiros falam em algo como R$ 0,04 a R$ 0,08 por mensagem de utilidade e perto de R$ 0,38 por mensagem de marketing, mas divergem entre si. **Usar só a tabela oficial para fechar preço.**
- Por um parceiro (BSP), soma-se a margem dele.

### A decidir: o que acontece quando a franquia acaba (superado em 17/11/2026: a franquia saiu, o espaço paga a Meta direto; doc `technical/07` §1.5)
O Pro inclui uma franquia mensal (hoje 1.000 no mock). Opções para o excedente:

| | Como funciona | A favor | Contra |
|---|---|---|---|
| **A. Para de enviar** | Automático pausa; assistido continua | Custo previsível para nós | O espaço perde lembretes no fim do mês |
| **B. Cobra o excedente na fatura seguinte** | Conta por mensagem e cobra junto da assinatura | Nunca para | Fatura variável pode assustar |
| **C. Pacotes adicionais pré-pagos** | O espaço compra mais mensagens quando avisado | Sem surpresa na fatura | Exige compra avulsa |

**Recomendação:** aviso em 80% e 100% da franquia, com **C** (pacote adicional) e, sem pacote, **A** (pausa o automático e mantém o assistido). Evita fatura surpresa e protege nosso custo.

### Outros pontos
- **Peso por categoria:** como marketing custa várias vezes mais que utilidade, a franquia pode contar mensagens de marketing com peso maior, ou separar parabéns e "Sentimos sua falta" numa franquia menor. Decidir junto com o preço do Pro.
- **Acompanhamento de custo por espaço:** registrar a categoria de cada envio para saber o custo real por cliente.
- **Quem é o pagador na Meta:** o GestaraHub (direto ou via parceiro), já que a franquia está inclusa no plano. A alternativa (cada espaço com cartão próprio na Meta) foi descartada na prática: complica o cadastro e tira o controle da franquia.

## 4. Fluxo 3: mensalidade online dos alunos

### Modelo
- O dinheiro cai **na conta do espaço**, não do GestaraHub: cada espaço vira uma **subconta** no provedor de pagamento (cadastro com documentos: conhecer o cliente).
- O GestaraHub ganha uma **taxa por transação** retida automaticamente (**split**). O Pro tem taxa reduzida (doc 13).
- Baixa automática da mensalidade pelo aviso (webhook) do provedor. Isso substitui o "Simular pagamento" e a baixa do Pix Automático simulado.

### Decidido em 21/10/2026: tarifa do Asaas e taxa do GestaraHub
- **Taxa do GestaraHub:** percentual por cobrança online recebida, com mínimo e teto (26/11/2026, doc 13): 1,5% de R$ 0,99 a R$ 9,90 no Grátis; 1% de R$ 0,69 a R$ 6,90 no Profissional e no Expansão (split retido na liquidação). Antes: R$ 1,99 e R$ 1,29 fixos.
- **Quem paga a tarifa do Asaas:** o **espaço**, pela subconta dele, além da taxa do GestaraHub (opção A; a B, absorver a tarifa dentro do split, foi descartada porque R$ 1,29 não cobre um Pix de R$ 1,99 nem o percentual do cartão).
- **Cadastro da subconta (22/10/2026).** "Ativar conta de recebimento" pede o que o Asaas exige em `POST /v3/accounts`: nome, CPF ou CNPJ, e-mail, celular, **renda ou faturamento mensal** (antes ia um valor fixo de R$ 5.000) e **endereço** (CEP, rua, número, bairro; preenchido com o endereço da unidade, quando houver). CPF pede a **data de nascimento**; CNPJ pede o **tipo de empresa** (o campo só aparece nesse caso). O servidor confere tudo antes de chamar o Asaas e responde em português. A chave da subconta é lida de `apiKey` ou de `accessToken.apiKey` (formato atual da resposta).
- **QR do Pix sem imagem guardada (22/10/2026).** O QR é só o desenho do copia e cola, então o banco guarda apenas `pix_copy_paste` e a tela desenha o QR na hora (`components/shared/pix-qr-code.tsx`, SVG com `qrcode.react`), na página `/p/<código>` e no "Cobrar online". A imagem em base64 do Asaas deixou de ser gravada (cerca de 85% menos por código). A coluna `pix_qr_code_base64` fica vazia nas linhas novas e sai numa migração separada.
- **Uma subconta por espaço (07/12/2026).** O Asaas cobra R$ 12,90 da conta principal por subconta criada ("Taxa de criação de subconta", debitada uns 3 dias depois), e depois de 48 h a subconta não sai pela API. Antes de chamar `POST /v3/accounts`, `setupSubaccountAction` marca `organizations.gateway_status` como `opening:<data>` com um update condicional (só se `gateway_account_id` está vazio e o status é o lido): dois pedidos ao mesmo tempo, só um passa. Espaço com subconta recebe "Este espaço já tem conta de recebimento."; abertura em curso, "A ativação já está em andamento". O Asaas recusou (dados, e-mail em uso): a marca volta ao status anterior. Resposta perdida ou falha ao gravar depois de abrir: a marca fica. Marca com mais de 5 minutos vale como tentativa morta: antes de abrir de novo, procura no Asaas uma subconta com o mesmo e-mail e documento e, se achar, avisa a equipe (`subaccount.opened-without-key`) em vez de abrir outra. Regra pura em `services/onlinePayments/subaccountClaim.ts` (testada); o painel admin mostra "Abrindo a conta". Trocar de subconta exige limpar `gateway_account_id` à mão. Quem paga os R$ 12,90 (absorver ou repassar) está em aberto, esperando a resposta do gerente de contas sobre isenção.
- **Quem paga a cobrança online (22/10/2026).** O Asaas exige o CPF de quem paga (`POST /v3/customers`). Regra: aluno **maior de idade** (ou sem data de nascimento) paga com o **próprio CPF** (`clients.cpf`, migração 37); aluno **menor** paga pelo **responsável financeiro** (em `guardians`: `cpf` e `financial`; sem marca, o primeiro responsável com CPF). Sem esse CPF, a conta real não gera Pix nem link e a tela diz o que cadastrar. O CPF de teste aleatório do sandbox saiu. Regra pura em `@gestarahub/core/payer` (`resolveOnlinePayer`, testada); o cliente no Asaas é achado pelo id do aluno e atualizado (nome, CPF, celular só DDD + número, e-mail e endereço do cadastro). **Sem cliente para o aluno, cria um novo; a busca pelo CPF só vale sem o id do aluno (12/11/2026):** antes, um CPF digitado na página pública achava o cliente de outro aluno e a fatura saía com o nome dessa outra pessoa. Irmãos com o mesmo responsável ficam com um cliente cada no Asaas, que aceita CPF repetido (`createOrFindCustomer` em `lib/asaas/client.ts`).
- **Topo da fatura acompanha Configurações (13/11/2026, decidido com o dono).** O nome, o documento, o e-mail, o telefone e o endereço no topo da fatura do parceiro vêm dos dados comerciais da subconta, digitados em "Ativar recebimentos"; até aqui não acompanhavam Configurações. Agora, ao salvar Configurações com telefone ou endereço mudados, os dois seguem para a subconta (`syncSubaccountContactAction` em `services/onlinePayments/subaccountContactActions.ts`: lê o que está salvo no banco, parte dos dados atuais no parceiro com `GET /v3/myAccount/commercialInfo` e envia só o que mudou com `POST`, regra pura `buildCommercialInfoUpdate`, testada). Celular vai em `mobilePhone`, fixo em `phone`; o endereço só vai inteiro (CEP, rua, número e bairro; a cidade o parceiro tira do CEP). Nome do titular, documento, nascimento, renda e e-mail financeiro não mudam por aqui: são da abertura da conta e o parceiro confere. A tela diz o resultado: "também na fatura", "o parceiro vai conferir" (situação `PENDING` ou `AWAITING_ACTION_AUTHORIZATION`) ou que a fatura segue com os dados antigos (falha, com o motivo); o salvar nunca é desfeito por isso. Sem subconta, nada é chamado.
- **Link mostrado ao espaço (22/10/2026).** O "Cobrar online" mostra e copia o endereço do GestaraHub (`/p/<código>`), o mesmo da mensagem do WhatsApp; o do Asaas só aparece em código antigo sem endereço público.
- **Textos legais alinhados às taxas (22/10/2026).** A tabela de "Ativar conta de recebimento" mostra, por meio, a **tarifa do parceiro** (valor sem promoção, de `ASAAS_FEES`) e a **taxa do GestaraHub** (`PLATFORM_SPLIT_CENTS`) separadas; antes mostrava só a taxa do GestaraHub como se fosse o custo total. A cláusula 2 dos termos de intermediação passou a reter as duas partes e a citar o repasse ao aluno (versão `subaccount-v1.1`). Termos de uso e aviso de aceite: encerramento só pelo e-mail de suporte (não há tela), dados enviados para abrir a conta e CPF de quem paga. Resolvido em seguida: nomes **Profissional** e **Expansão** em todo texto visível (código segue `pro`/`scale`); a meta de SLA saiu dos Termos; a transferência Pix da subconta para a conta do titular é grátis só nas **30 primeiras do mês**, depois R$ 2,00 cada (TED R$ 5,00), lido em `GET /v3/myAccount/fees` da subconta no sandbox. O Asaas também cobra notificação ao aluno (SMS R$ 0,50, WhatsApp e ligação R$ 0,55) quando ligada no cliente. Por isso o cliente do aluno é criado e atualizado com `notificationDisabled: true`: os avisos saem só do GestaraHub. A assinatura dos planos (conta principal) não mudou.
- **Pago x disponível (22/10/2026).** Pela doc do Asaas, `PAYMENT_CONFIRMED` é "pago, saldo ainda não disponível" e `PAYMENT_RECEIVED` é "valor disponível" (cartão de crédito: cerca de 32 dias; débito: 3; Pix e boleto: na hora). O webhook grava `online_payments.credit_date` (de `estimatedCreditDate`/`creditDate`) e `funds_released` (migração 38); um CONFIRMED atrasado não desfaz o RECEIVED. Na tela de Recebimentos online: "Disponível para saque" é o saldo do Asaas; "A liberar (cartão)" soma o líquido pago e não liberado, com a próxima data (o `GET /v3/finance/balance` só traz `balance`, e o antigo `awaitingPayment` não existia, por isso ficava zerado); "Recebido no mês" conta só o já liberado; o status mostra "Libera em dd/mm". Um só botão de saque, no cabeçalho.
- **Página do pagamento pago (22/10/2026).** `/p/<código>` paga mostra "Pagamento confirmado" e os dados do pagamento: valor, a que se refere (mensalidade com o mês), espaço, data e hora, forma (Pix, cartão de crédito ou débito, boleto; "Registrado pelo espaço" na baixa manual) e o código. Botões: "Ver comprovante" (o `transactionReceiptUrl` do aviso do Asaas, em `online_payments.receipt_url`, migração 39) e "Dúvidas? Falar com o espaço" (WhatsApp do telefone da unidade, com o código na mensagem). Continua sem nenhum dado do aluno. Depois: valor em destaque no topo; com a taxa repassada, a tabela mostra a cobrança e a "Taxa do pagamento online" (por que pagou mais); "Salvar comprovante" imprime a própria página (PDF pelo navegador, vale para qualquer pagamento) e o comprovante do Asaas fica como link secundário; o código tem botão de copiar.
- **Tarifas por subconta (decidido em 21/10/2026).** Cada conta do Asaas tem a própria tabela (a promoção começa na criação da conta e termina em datas diferentes). A tarifa da **conta principal** (assinatura dos planos) é custo do GestaraHub e nunca aparece para o espaço nem é gravada. A de cada **subconta** vem de `GET /v3/myAccount/fees` com a chave dela e fica em `organizations.gateway_fees` (jsonb, crua: valor cheio, promoção e data de fim) com `gateway_fees_synced_at`.
  - **Taxa efetiva pela data:** a promoção vale até a véspera do fim; no dia do fim volta o valor cheio, sem buscar nada (`effectiveGatewayFees` em `packages/core/src/payment-fees.ts`).
  - **Quando busca:** (1) na ativação da subconta; (2) por idade, ao ler a organização, se a tabela tem mais de 24 horas (em `after`, sem atrasar a tela); (3) quando o webhook traz a tarifa real e ela não bate com a tabela para aquele meio (tolerância de 1 centavo). O Asaas não avisa mudança de tarifa por webhook. Rotina diária (Supabase Cron) para todas as subcontas fica para quando houver muitos espaços.
  - **Reserva:** sem tabela gravada ou com falha na busca, `ASAAS_FEES` com o padrão do Asaas **sem** promoção (Pix R$ 1,99; crédito 2,99% + R$ 0,49; débito 1,89% + R$ 0,35; boleto R$ 1,99): na dúvida, a prévia mostra taxa a mais, nunca a menos.
- **Webhook de baixa automática por subconta.** O webhook é por conta: o da conta principal não recebe eventos das subcontas. Na ativação, o GestaraHub cadastra na subconta o webhook "GestaraHub" (eventos de pagamento recebido, confirmado, vencido e excluído) com `ASAAS_WEBHOOK_URL` e o token `ASAAS_WEBHOOK_SECRET`. Se a URL mudar (túnel local, domínio), a subconta é recadastrada no próximo acesso (`gateway_webhook_url` guarda a última). Sem as variáveis, a subconta funciona sem baixa automática. A rota recusa pedido sem o cabeçalho `asaas-access-token` certo e, em produção, recusa se o token não estiver configurado.
- **Arredondamento igual ao do Asaas (21/10/2026).** O Asaas **trunca** a parte percentual da tarifa (R$ 42,63 a 1,99% = 0,8483 vira R$ 0,84), conferido em 8 valores no sandbox. `gatewayFeeCents` faz o mesmo, e o repasse procura o menor valor que cobre as taxas: o espaço recebe exatamente o valor da cobrança (antes, o arredondamento comum cobrava 1 centavo a mais do aluno e entrava R$ 40,01 numa cobrança de R$ 40,00).
- **Acerto na cobrança paga online:** em Cobranças, o selo "Pago online" abre o detalhe: quanto o aluno pagou (e por qual meio), tarifa do Asaas, taxa GestaraHub e quanto entrou na conta, com o aviso de repasse ou absorção.
- **Cancelar aqui cancela no Asaas (21/10/2026).** Gerar um código novo, dar baixa manual, cancelar a cobrança, trocar plano, inativar ou tirar da aula cancela a cobrança online no GestaraHub **e** no Asaas (`DELETE /v3/payments/{id}` com a chave da subconta); antes, a do Asaas ficava aberta e o aluno ainda podia pagar o link ou o QR antigo. Se o Asaas recusar porque o aluno acabou de pagar, não cancela aqui: o pagamento vale e o webhook dá a baixa. Se o Asaas falhar, cancela aqui, marca `gateway_cancel_pending` e tenta de novo quando o app ler a organização. O histórico da subconta vem do banco do GestaraHub (`online_payments`), não do Asaas.
- **Expiração igual nos dois lados (21/10/2026).** A validade da cobrança online é a de Recebimentos online ("Validade padrão do Pix", 24 h por padrão; vale também para os links). O Asaas só recebe a **data** de vencimento e, vencida, a cobrança lá **continua pagável**. Agora, passada a validade, o app marca como expirada e **exclui no Asaas** (ao ler a organização, o histórico ou a cobrança; e também quando chega o aviso `PAYMENT_OVERDUE`). Já paga no Asaas: não expira, o webhook dá a baixa. Falha no Asaas: expira aqui e tenta de novo depois.
- **Histórico de movimentações (Recebimentos online, 21/10/2026).** Responde "o que passou pela subconta e quanto ficou", não "o aluno pagou?" (isso é Cobranças, que vê todas as formas, inclusive manual). Filtros no banco, com paginação: **período** (botão que abre sugestões: este mês, mês passado, trimestre, semestre, ano, últimos 12 meses, todo o período; e intervalo livre De/Até; pela data do pagamento, ou da criação se não pago; horário de Brasília; abre em "Este mês"), **situação** (abre em "Pagas e aguardando"; Pagas, Aguardando, Canceladas, Todas) e **forma** (Pix, Cartão, Boleto, O aluno escolhe). Sem linha de resumo abaixo dos filtros (removida a pedido); o cartão do topo passa a ser "Recebido líquido no mês", com as taxas do mês. A análise entre meses (lado a lado, exportação) fica para Relatórios. O filtro de período é o componente compartilhado `components/shared/period-range-picker.tsx`. Sem coluna de aluno por decisão: se fizer falta, o nome aparece ao clicar na linha, com link para a cobrança. A leitura usa o cliente do usuário (RLS), não a chave de serviço.
- **Testar o webhook localmente:** `pnpm tunnel` (raiz) sobe um túnel do Cloudflare (`brew install cloudflared`) para `localhost:3200`, grava `ASAAS_WEBHOOK_URL` no `apps/web/.env.local` e cria `ASAAS_WEBHOOK_SECRET` se faltar. O endereço muda a cada execução: depois de subir, reinicie o `pnpm dev` e abra o app (Configurações > Pagamento online) para a subconta ser recadastrada. Pagamento de teste: link > cartão de crédito com número fictício válido, validade futura, CVV 123; recusa com Mastercard 5184019740373151 ou Visa 4916561358240741 (doc do Asaas, "Testando pagamento com cartão de crédito").
- **Formas de cobrança online (decidido em 21/10/2026).** No Asaas cada cobrança tem um `billingType` só; o `UNDEFINED` mostra Pix, boleto e cartão juntos e não deixa escolher um subconjunto. Por isso:
  - **Recebimentos online > Formas de pagamento:** o espaço liga Pix, Cartão e Boleto (padrão: Pix e Cartão sim, Boleto não; ao menos uma ligada).
  - **Cobrar online:** quem cobra escolhe uma forma por cobrança, entre as ligadas: Pix (`PIX`, QR na hora), Link de cartão (`CREDIT_CARD`, a fatura oferece crédito e débito; o débito não passa pela API), Boleto (`BOLETO`) e **O aluno escolhe** (`UNDEFINED`), que só aparece com as três ligadas.
  - **Taxas na prévia:** Pix exato; cartão entre débito e crédito; boleto entre boleto e Pix (a fatura do boleto costuma trazer QR de Pix, a confirmar no sandbox); o aluno escolhe, entre os quatro meios. Com repasse, o acréscimo cobre o meio mais caro.
  - **Repasse padrão por forma** (Pix, cartão, boleto, o aluno escolhe), com o geral como reserva; ajustável em cada cobrança.
  - Não se gera uma cobrança por forma para a mesma dívida: o aluno poderia pagar duas.
  - Boleto e "o aluno escolhe" sem o meio confirmado ficam como forma "Outro" na cobrança do aluno; com o webhook, Pix vira Pix e cartão vira Cartão.
  - Pix Automático real fica para depois (exige CNPJ com 6 meses, sem split na primeira cobrança).
- **Repasse ao aluno:** por meio (Pix e link), configurado em Pagamento online e ajustável a cada cobrança. Pix: acréscimo fixo (tarifa + taxa). Link: gross-up `(valor + taxa + fixo) / (1 - percentual)`, arredondado para cima para o líquido nunca ficar abaixo do valor.
- **Gravado na cobrança online:** `gatewayFeeCents`, `splitAmountCents`, `netAmountCents`, `feePassedToCustomer` e `paidMethod`. Ao gerar o link, a tarifa gravada é a do crédito (a maior). No pagamento, o webhook do Asaas traz `netValue` (já sem a tarifa dele) e `billingType`: a tarifa vira a real (`valor - netValue`), o líquido vira `netValue - split` e `paidMethod` guarda crédito, débito ou Pix (21/10/2026).
- **Na tela (21/10/2026, a pedido: uma taxa só):** tarifa do Asaas e taxa GestaraHub aparecem **somadas** como "Taxas", com o detalhe ("Asaas R$ x + GestaraHub R$ y") ao passar o mouse na modal e num popup ao clicar no valor do histórico (tarifa do Asaas pelo meio usado, taxa GestaraHub fixa, aviso de estimativa no link não pago e de repasse). A modal mostra três linhas: "Aluno paga", "Taxas" e "Você recebe"; no link, taxas e líquido aparecem como faixa ("R$ 120,01 a R$ 120,27", débito a crédito) e o popup das taxas detalha cada meio. O histórico da subconta tem uma coluna "Taxas"; link ainda não pago mostra "até" nas taxas e "a partir de" no líquido; pago mostra "Link · Crédito" ou "Link · Débito" com os valores reais. Cobranças anteriores à coluna de tarifa somam só a taxa GestaraHub.

### Decidido em 22/10/2026: validade, cron e página do aluno

- **O Asaas aceita pagamento até 12 meses depois do vencimento** (o QR dinâmico vale esse tempo). A validade do GestaraHub (24h por padrão) só vale porque o app **cancela a cobrança no Asaas** quando ela vence: um cron de hora em hora (`online-payments-expiry`, migração 34) faz isso para todos os espaços numa consulta só, pelo índice parcial dos pagamentos em aberto. As telas "Cobrar online" e o histórico de recebimentos também expiram ao abrir.
- **Página do aluno** (`/p/<código>`, migração 35): cada pagamento online tem um código curto e aleatório, e as mensagens (o "Enviar pelo WhatsApp" do Cobrar online e o lembrete da cobrança) levam esse endereço em vez do Pix solto ou do link do Asaas. A página mostra o nome do espaço, o que é cobrado e o valor, nunca dados do aluno:
  - em aberto, Pix: QR, código copia e cola e "Copiar código Pix", com a validade;
  - em aberto, cartão: segue direto para a fatura do parceiro;
  - vencido, cancelado ou substituído: "Este link venceu. Peça um novo para {espaço}";
  - pago: "Esta cobrança já está paga".
  A primeira abertura fica gravada (`opened_at`), para mostrar depois quem viu a cobrança. A página não substitui o cancelamento no Asaas: o código copiado continua pagável no banco até o cron cancelar.

### A decidir
- **Pendente (21/10/2026): e-mail do webhook.** Definir `ASAAS_WEBHOOK_EMAIL` com um e-mail do domínio `gestarahub.com.br` (por exemplo, `integracoes@gestarahub.com.br`) no `.env.local` e nas variáveis da Vercel. Até lá, o cadastro usa o e-mail da conta principal do Asaas. Depois de trocar, os webhooks já cadastrados não mudam sozinhos: é preciso recadastrar (trocar a URL ou rodar o cadastro de novo).
- **Estorno:** desfazer pagamento online não é permitido na demonstração ([DECIDIR] no doc 25, seção 4).
- **Pix Automático exige CNPJ ativo há pelo menos 6 meses** (registrado no doc 25). Espaços com CPF ou CNPJ novo ficam com Pix e link avulsos.
- **Cartão de crédito** para o aluno: entra agora ou depois?

### Análise da conta no Asaas (25/11/2026)

A subconta nasce "Pendente" no Asaas: o titular cria a senha (e-mail "Bem-vindo ao Asaas", link de 10 minutos) e envia os documentos; só com a aprovação geral (`general: APPROVED`) a conta está pronta de verdade (saques). Antes, o GestaraHub mostrava "Conta ativa" logo depois de criar a subconta.

- **Situação real:** `services/onlinePayments/accountStatus.ts` lê `GET /myAccount/status/` e `GET /myAccount/documents` com a chave da subconta e grava a situação em `settings.onlinePayments.asaasStatus`. Os avisos `ACCOUNT_STATUS_*` (aprovação geral, documentos, dados comerciais) entraram no webhook de cada subconta; a impressão do webhook ganhou a versão dos eventos, e as subcontas antigas são recadastradas sozinhas na próxima leitura.
- **Tela:** enquanto não aprovada, Recebimentos online mostra "Em análise no Asaas" (ou "Conta recusada no Asaas") no lugar de "Conta ativa" e o cartão **"Deixe sua conta pronta"**: conta criada, criar a senha (botão "Abrir o Asaas"), cada documento pedido com a situação e "Enviar no Asaas" (o link de envio do Asaas quando vem, `onboardingUrl`; sem ele, a entrada do Asaas) e a análise (até 48 h). Recusada: o motivo e "Falar com o suporte". Lê de novo ao voltar para a aba. Conta de antes de 25/11 sem leitura nenhuma continua "Conta ativa" até a primeira leitura.
- **Webhook recusado (25/11/2026, versão 4 dos eventos):** os avisos de Pix Automático saíram da lista: subconta sem o recurso liberado fazia o Asaas recusar o webhook inteiro, e o app tentava de novo a cada tela (50 vezes em minutos). Agora, se o Asaas recusar a lista completa (400), o webhook sai com a essencial (pagamentos, estornos e análise da conta); se falhar de vez, a próxima tentativa só depois de 6 horas (`#falhou@` em `gateway_webhook_url`).
- **Chave Pix só na aprovação (25/11/2026):** a ativação não cria mais a chave Pix (o Asaas recusava: "A sua conta ainda não está totalmente aprovada para utilizar o Pix", e o erro caía no registro). Ela é criada quando chega a aprovação. Antes disso, gerar Pix numa conta em análise responde "O Pix libera quando o Asaas aprovar a sua conta de recebimento" sem criar a cobrança no Asaas; conta sem leitura nenhuma segue como antes, e a recusa do Asaas no meio do caminho vira a mesma mensagem. O link de pagamento (cartão) não é bloqueado.
- **Aprovada:** registra na Auditoria, cria a chave Pix (o Asaas pode ter recusado para conta pendente) e manda "Conta de recebimento aprovada" ao dono e ao gerente, uma vez só.
- **Painel admin:** aba Recebimentos online do espaço mostra "Análise no Asaas".
- **Avisos das subcontas, marcados de uma vez (25/11/2026):** `WEBHOOK_EVENTS` em `gatewaySetup.ts` traz os que vamos usar (cobranças, estorno e contestação, saques, saldo bloqueado, análise da conta inteira, chave de API e Pix Automático), com os nomes conferidos na lista do Asaas. A rota reconhece qualquer aviso: o que ainda não trata fica no registro de avisos como "ainda não tratado" e responde 200 (recusar fazia o Asaas pausar a fila da subconta, com os pagamentos junto). Estorno e contestação de aluno já eram tratados no código, mas não estavam marcados: passam a chegar. A versão dos eventos (`WEBHOOK_EVENTS_VERSION`) entra na impressão do webhook e recadastra as subcontas na próxima leitura.
- **Teste:** `services/onlinePayments/__tests__/accountStatus.db.test.ts`.
- **Depois:** o link de envio (`onboardingUrl`) é do modelo BaaS, combinado com o gerente de contas do Asaas; e o envio dos documentos dentro do GestaraHub (identidade e selfie passando pelo servidor, peso de LGPD). Ambos em `docs/pendencias.md`.

### Chave de API da subconta (27/11/2026)

O GestaraHub usa a chave da subconta em tudo do espaço: Pix, link, saldo, saque, estorno e a situação da conta. O Asaas **desabilita** a chave parada por 3 meses e a **expira de vez** aos 6 (aviso da tela de Chaves de API da subconta de produção, 27/11/2026; na BaaS, a documentação diz que só a expiração vale). Desabilitada, o titular religa na mesma tela; expirada não volta, só uma nova. Conferido em produção (27/11/2026): o titular entra no Asaas da subconta, menu do perfil (canto de cima à direita) → Integrações → aba Chaves de API, e tem "Gerar chave de API" (até 10 chaves).

- **Manter viva:** a rotina diária (`cron/daily`) usa a chave de cada espaço ativo com subconta uma vez por semana, numa leitura leve da situação da conta (`keepSpaceApiKeyAlive`). O aviso `ACCESS_TOKEN_EXPIRING_SOON` usa a chave na hora.
- **Avisos `ACCESS_TOKEN_*`** (webhook da subconta): `EXPIRED`, `DISABLED` e `DELETED`, ou a chave recusada (401/403) no uso da rotina, deixam a chave **inválida**: o "Cobrar online" trava no menu ("indisponível no momento") e no servidor ("O recebimento online está indisponível no momento. Já estamos resolvendo; enquanto isso, registre o pagamento à mão."), a Auditoria do espaço registra e sai um erro para o dono da plataforma (painel admin, Saúde, e resumo diário). Como o aviso não diz qual das chaves da conta foi (são até 10) e pode chegar atrasado (fila pausada e retomada), `EXPIRED`, `DISABLED` e `DELETED` só travam se a chave em uso for recusada naquele momento; se ela funciona, o aviso era de outra chave e fica só registrado. `ENABLED` confere com um uso e libera. `CREATED` só fica registrado (o valor da chave nunca vem no aviso).
- A situação fica em `settings.onlinePayments.apiKeyStatus` (só o servidor grava; a gravação das configurações pelo navegador ignora o campo). Painel admin: cartão "Chave da conta de recebimento sem valer" em Saúde e o campo "Chave de API" no espaço (aba Recebimentos online). Código: `services/onlinePayments/apiKeyHealth.ts`.
- **Alertas quando a chave deixa de valer:**
  - **Espaço (web):** aviso urgente no sino, fixo e com modal ("Recebimento online parado"); cartão vermelho no topo de Recebimentos online; e-mail ao dono e ao gerente (uma vez, na passagem para inválida); "Cobrar online (indisponível no momento)" no menu da cobrança.
  - **Plataforma (admin):** cartão "Chave da conta de recebimento sem valer" em Saúde, campo "Chave de API" no espaço e o erro `asaas.chave-da-subconta` no registro de erros e no resumo diário.
- **Último recurso, pelo próprio espaço:** no cartão de Recebimentos online, "Cadastrar chave nova" (quem tem `finance:manage`) abre a gaveta com o passo a passo (entrar no Asaas da conta de recebimento, menu do perfil → Integrações → aba Chaves de API, "Gerar chave de API" e copiar; chave só desabilitada se religa na mesma tela) e o campo da chave. O servidor só aceita a chave da mesma conta: a carteira que ela devolve (`GET /wallets`) precisa ser a do espaço. Grava, volta a valer e registra na Auditoria ("cadastrou uma chave nova da conta de recebimento", segurança). A chave nunca vai para log, Auditoria ou resposta (`subaccountKeyActions.ts`).
- **Trocar a chave (roteiro manual, por enquanto):** a conta principal pode criar chave para a subconta (`POST /v3/accounts/{id}/accessTokens`), mas o Asaas exige liberar o acesso no painel (Integrações → Chaves de API → "Gerenciamento de Chaves de API de Subcontas", vale 2 horas), a **lista de IPs** ligada com o IP de saída do servidor e a operação no BaaS. A lista de IPs vale para **todas** as chamadas da chave principal: sem IP fixo na Vercel, ligá-la recusa as cobranças do app. Hoje, a chave nova vem pelo titular (Asaas da própria subconta) ou pelo suporte do Asaas, gravada à mão no cofre; ativar a subconta de novo grava a chave nova e zera a situação. Com IP fixo (Vercel ou um serviço de saída), entra o botão "Gerar chave nova" no painel admin (`docs/pendencias.md`).

### Homologação BaaS do Asaas (04/12/2026)

Para passar do limite de 10 subcontas, o Asaas pede a homologação no modelo BaaS (playbook "Playbook de BaaS para clientes Asaas" e Resolução Conjunta nº 16/2025 do Banco Central). Somos o **Modelo A, Direto Tomador**: o espaço abre e usa a conta de pagamento dentro do GestaraHub.

O que o playbook exige e como ficou:
- **Selo "Serviços financeiros Asaas"** em toda tela que abre conta, cobra ou movimenta dinheiro: `AsaasSeal` em `components/shared/asaas-seal.tsx`, com as URLs homologadas para a nossa conta (o `id` é nosso; a arte muda no mesmo endereço, sem copiar para o projeto). Tema claro: selo **positivo** (azul). Tema escuro: **negativo branco**. O negativo preto fica sem uso (serve para fundo claro sem cor). O selo é link para o site do Asaas (`noopener noreferrer` no `<a>`); o `<img>` não pode ter `no-referrer`, porque o Asaas confere pelo Referer que o selo carregou no nosso domínio (o site manda a origem, `strict-origin-when-cross-origin`; a CSP já aceita imagem `https:`).
- **Onde o selo aparece:** rodapé de "Ativar conta de recebimento" (a tela do exemplo do playbook), rodapé do saque, rodapé da cobrança online (Pix, link e boleto) e fim da tela Recebimentos online, nesta com a frase de quem presta o serviço e o suporte do Asaas (`AsaasFinancialNotice`).
- **Suporte do Asaas ao cliente final:** 0800 009 0037 e contato@asaas.com.br, em Recebimentos online, nos Termos de uso e no contrato da conta de recebimento.
- **Cláusula modelo de prestação de serviços financeiros** nos Termos de uso (§4, v1.4), na cláusula 2 do aceite do app e no contrato da conta de recebimento (`subaccount-v1.2`). A razão social do Asaas fica em `ASAAS_LEGAL_NAME` (`config/site.ts`).
- **Nomenclatura:** saiu "intermediação", "procuradora", "Termos de Intermediação", "repasse direto na sua conta" e "ou outros arranjos financeiros" (o playbook veda mais de um prestador). A taxa do GestaraHub passou a ser "taxa de uso da plataforma (software)", separada da tarifa do Asaas; o GestaraHub não retém valores, quem retém é o Asaas, e a plataforma só pode suspender o acesso ao recebimento online.
- **Fica com o Asaas:** contrato de BaaS e checklist de Segurança da Informação depois da análise (até 3 dias úteis).
- A landing segue citando "parceiro de pagamentos regulado", sem selo: o playbook fala das telas onde o dinheiro se movimenta.

## 5. Provedores de pagamento (a validar)

O ideal é **um provedor para os fluxos 1 e 3**: assinatura, subcontas, split e Pix Automático no mesmo lugar.

### 5.1 Provedor Escolhido: Asaas (19/10/2026)
O **Asaas** foi o provedor escolhido por cobrir com maturidade todos os requisitos técnicos e comerciais:
1. **API de Subcontas e Split nativo:** Criação de subcontas filhas via API para cada academia, com retenção automática da taxa do GestaraHub na liquidação de cada mensalidade (sem que o dinheiro transite pela conta bancária da plataforma).
2. **Pix e Pix Automático:** Suporte a Pix avulso com baixa imediata e documentação para cobrança recorrente.
3. **Compatibilidade com Supabase Serverless (Edge Functions):** Autenticação por API Key (Bearer Token) simples, sem exigir certificado digital de cliente `.p12`/mTLS ou IP fixo.
4. **Assinatura da Plataforma:** Cobrança recorrente dos planos Pro e Scale no mesmo provedor.

### Critérios técnicos (backend serverless no Supabase, ver [../technical/08-backend-supabase.md](../technical/08-backend-supabase.md))

O backend roda em funções serverless (Edge Functions), sem servidor sempre ligado. O provedor precisa caber nisso:

- **Autenticação por chave de API simples.** Provedor que exige **certificado digital de cliente na conexão** (mTLS) precisa de teste antes: pelo que levantamos, a API Pix da Efí pede certificado; Asaas e Iugu usam chave de API. Confirmar se as Edge Functions conseguem usar o certificado; se não, esse provedor sai ou exige um intermediário.
- **Sem exigência de IP fixo.** Funções serverless não têm endereço de saída fixo. Se o provedor só aceitar chamadas de IPs liberados, precisa de um intermediário (custo e manutenção a mais).
- **Avisos (webhooks) com identificador do evento e assinatura**, para tratar repetidos e conferir a origem.
- **Consulta de status por API**, para a conferência diária das cobranças que ficaram sem aviso.

## 6. Ordem sugerida

1. Escolher o provedor (seção 5), já pensando nos fluxos 1 e 3.
2. **Fluxo 1** (assinatura): é o que paga o GestaraHub, e o Pro libera os outros dois.
3. **Fluxo 2** (WhatsApp): junto com a integração real ([07](../technical/07-integracao-whatsapp.md)).
4. **Fluxo 3** (mensalidade online com split): o maior ganho para o espaço e a "taxa transacional" do modelo de negócio.

## 7. Fontes

- [Meta: preços da WhatsApp Business Platform](https://developers.facebook.com/docs/whatsapp/pricing)
- [Hyperleap: calculadora de preços do WhatsApp no Brasil (2026)](https://hyperleap.ai/whatsapp-pricing-calculator-brazil)
- [Message Central: preços da API do WhatsApp no Brasil](https://www.messagecentral.com/blog/whatsapp-business-api-pricing-brazil)
- [Asaas: Pix Automático](https://docs.asaas.com/docs/pix-automatico) e [Assinaturas](https://docs.asaas.com/docs/assinaturas-recorrência)
- [Asaas: diferença entre Pix Automático e Assinaturas](https://docs.asaas.com/docs/diferença-entre-pix-automático-e-assinaturas)
- [Iugu: guia do Pix Automático](https://marketing.iugu.com/guiapixautomatico)
- [Efí: SDK oficial](https://github.com/efipay/sdk-php-apis-efi)
- [Banco Central: guia do Pix Automático](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/guia_pix_automatico.pdf)
- [Let's Money: Pix Automático completa um ano](https://www.letsmoney.com.br/noticias/pagbrasil-pix-automatico-um-ano-recorrencia/)
