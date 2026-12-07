# 25 — Pagamento online dos alunos (Pix, link e Pix Automático)

Data: 2026-10-24 (extraído do doc 05, seção 6, de 27/09/2026). Status: Feito (o Asaas real entrou depois; o simulado segue na demonstração e no e2e).
Código: `apps/web/src/services/payments/` (porta e adaptadores), `services/onlinePayments/`, `features/online-payments`, `lib/asaas/`, `app/api/webhooks/asaas/route.ts`.
Testes: `services/__tests__/online-payments.test.ts`, `services/onlinePayments/__tests__/`, `services/payments/__tests__/`.

> Sobre o Asaas: [`../guides/14-asaas-mcp.md`](../guides/14-asaas-mcp.md) (consulta da doc pelo assistente), [`../product/19-levantamento-pagamentos.md`](../product/19-levantamento-pagamentos.md) (levantamento dos fluxos). O que cada parte cobra e a regra das mensalidades: [`../product/15-regras-de-cobranca.md`](../product/15-regras-de-cobranca.md) e [doc 02](02-motor-de-cobranca.md). O financeiro do espaço está no [doc 05](05-modulo-financeiro.md) e o plano GestaraHub no [doc 24](24-plano-gestarahub.md).

## 1. O que simula

Nesta fase não há gateway real. Um **adaptador** isola o provedor, para trocar pelo real depois:

```ts
// apps/web/src/services/payments/paymentGateway.ts
export interface PaymentGateway {
  createPix(input: { chargeId: Id; amountCents: number; expiresInMinutes: number }): Promise<PixPayment>;
  createLink(input: { chargeId: Id; amountCents: number }): Promise<PaymentLinkPayment>;
  requestRecurringAuthorization(input: { studentId: Id; maxAmountCents: number }): Promise<RecurringAuthorization>;
}
export const mockPaymentGateway: PaymentGateway; // gera códigos fictícios, sem rede
```

## 2. Contrato

```ts
export type OnlinePaymentMethod = "pix" | "link";
export type OnlinePaymentStatus = "awaiting" | "paid" | "expired" | "canceled";

export interface OnlinePayment {
  id: Id;
  chargeId: Id;
  method: OnlinePaymentMethod;
  amountCents: number;
  status: OnlinePaymentStatus;
  pixCopyPaste?: string;     // "copia e cola" fictício
  linkUrl?: string;          // link fictício (página de demonstração)
  expiresAt: DateTimeISO;
  paidAt?: DateTimeISO;
  createdAt: DateTimeISO;
}

export type RecurringAuthorizationStatus = "pending" | "active" | "revoked";

/** Pix Automático: autorização do aluno para débito recorrente da mensalidade. */
export interface RecurringAuthorization {
  id: Id;
  organizationId: Id;
  studentId: Id;
  maxAmountCents: number;
  status: RecurringAuthorizationStatus;
  authorizedAt?: DateTimeISO;
  revokedAt?: DateTimeISO;
  createdAt: DateTimeISO;
}

export interface OnlinePaymentSettings {   // em OrganizationSettings
  enabled: boolean;
  pixKey?: string;           // exibida como dado da academia (simulado)
  defaultExpiresInMinutes?: number; // padrão 1440 (24 h)
}
```

`Charge` ganha `paidVia?: "manual" | "online" | "recurring"`, para saber como foi pago.

## 3. Fluxos

- **Cobrar online** (menu da cobrança em Mensalidades): escolhe Pix ou Link. Mostra o código copia-e-cola, um QR ilustrativo e o link, com botão **"Copiar"** e **"Enviar pelo WhatsApp"** (abre `wa.me` com a mensagem pronta; o envio automático fica para o módulo Comunicação).
- **Simular pagamento (demonstração):** botão visível só na demo, que marca o `OnlinePayment` como pago e a cobrança como `paid` com `method = "pix"` e `paidVia = "online"`.
- **Expiração:** `awaiting` com `expiresAt` passado vira `expired` na leitura. Pode gerar um novo.
- **Pix Automático:** no cadastro ou detalhe do aluno, **"Solicitar Pix Automático"** cria a autorização `pending`, e **"Simular autorização"** a ativa. Com autorização `active`, as mensalidades do aluno **com vencimento até hoje** são marcadas pagas na leitura, com `paidVia = "recurring"`, desde que o valor seja ≤ `maxAmountCents`. Acima do limite, fica pendente e mostra um aviso.
- **Requisito real, registrado para o futuro:** o Pix Automático exige CNPJ ativo há pelo menos 6 meses. Na demonstração não há checagem; a tela de configuração mostra o aviso.

## 4. Regras

- Só cobranças `pending` ou `overdue` podem ser cobradas online. Pagar manualmente cancela os `OnlinePayment` em aberto da cobrança.
- Cancelar a cobrança cancela os `OnlinePayment` dela.
- **Baixa pela rotina também vai à Auditoria (01/11/2026).** Quando a rotina de expiração encontra o pagamento já pago no Asaas e dá a baixa antes de o webhook chegar (`settlePaidAtGateway`), registra o mesmo evento do webhook ("Parceiro de pagamentos confirmou..."); antes só o webhook registrava, e o webhook que chegava depois via a cobrança já paga e não escrevia nada.
- **Erro do parceiro na ativação não chega cru à tela (01/11/2026).** `setupSubaccountAction` registra a frase do Asaas no registro de erros e devolve `{ error, field }` com mensagem neutra ("Não foi possível usar este e-mail. Informe outro e-mail financeiro.", "Confira o CPF ou CNPJ."): a frase original ("o e-mail X já está em uso") confirmava a um invasor que aquele e-mail tem conta no parceiro. O diálogo mostra a mensagem no campo indicado e foca nele.
- Desfazer o pagamento de uma cobrança paga online **não é permitido** na demonstração (seria estorno). **[DECIDIR]**
- **Conta real nunca recebe código de demonstração** (23/10/2026, achado 56). Se o parceiro falhar, a conta real recebe uma mensagem de erro e nada é gravado. Só o espaço de demonstração e o servidor do e2e caem no Pix simulado (`allowDemo` em `paymentGateway`, `services/payments/paymentGateway.ts`).
- **Pix logo depois de ativar a conta de recebimento:** a subconta nova não tem chave Pix, e o Asaas só cria uma temporária na primeira cobrança: o primeiro QR falhava ("Você não possui uma chave Pix cadastrada") e só o segundo saía (visto em 01/11/2026).
  - Na ativação, depois das tarifas e do webhook, `ensureSubaccountPixKey` (`services/onlinePayments/gatewaySetup.ts`) cria uma chave aleatória (EVP, a única que a API aceita) se a subconta não tem nenhuma; falhar aqui não desfaz a ativação.
  - Na hora do Pix, se o QR falha por falta de chave, `asaasAdapter.createPix` cria a chave e pede o QR de novo uma vez. Só se ainda falhar a cobrança é cancelada no Asaas (não fica órfã) e a tela mostra "A conta ainda está liberando o Pix. Tente de novo em alguns minutos." (`PixNotReadyError`).
  - Outro erro na busca do QR também cancela a cobrança no parceiro, sem tentar criar chave.
  - Limites do Asaas: uma chave por minuto, 5 por conta PF e 20 por PJ (`POST /v3/pix/addressKeys`).
- **"Simular liquidação (Sandbox)" não é um pagamento de verdade** (01/11/2026, decidido manter assim). O botão pede ao Asaas um recebimento em dinheiro (`receiveInCash`, em `simulateOnlinePaidAction`): sem tarifa (o líquido volta igual ao bruto e o extrato mostra "Tarifa do Asaas: não registrada"), sem crédito no saldo da subconta (disponível para saque fica zerado) e liberado na hora até no cartão. Em produção o botão não existe e o webhook grava a tarifa real. Se um dia for preciso ver tarifa e saldo no sandbox, o Asaas tem `POST /v3/sandbox/payment/{id}/confirm`, que confirma a cobrança como um pagamento real.
- **No Financeiro, a taxa que ficou com o espaço sai numa linha própria** (01/11/2026): a cobrança entra cheia e "Taxas de pagamento online" sai no dia do pagamento (doc 05 §4.3); o DRE mostra o mesmo valor em "Deduções".
- **Taxa do GestaraHub só quando o parceiro a retém** (31/10/2026, decisão 4 do diário da noite, confirmada pelo usuário). Com o Asaas e sem `ASAAS_MASTER_WALLET_ID`, não há split: a taxa é zero, não entra no valor repassado ao aluno nem sai do líquido do espaço. Um ponto só decide isso no servidor, `effectivePlatformSplitCents` (`services/payments/platformSplit.ts`), usado por "Cobrar online", pelo checkout, pela fatura gerada e pela página pública. Sem o Asaas (demonstração e e2e), o provedor de demonstração segue simulando a taxa.

## 7. Fatura Pública e Autoatendimento do Aluno (/p/c/:id)

- Quando uma cobrança em aberto não possui pagamento online gerado previamente e o espaço possui Recebimentos Online ativo (`onlinePayments.enabled = true`), os lembretes automáticos e manuais de cobrança enviam o link da fatura do GestaraHub: `/p/c/:chargeId`.
- **Quem paga e o CPF** (`services/server/chargeInvoiceActions.ts`; a página é aberta sem login, por quem tiver o link):
  - Com CPF válido no cadastro (do aluno, ou do responsável financeiro se for menor), a página mostra as formas aceitas pelo espaço.
  - Adulto sem CPF no cadastro: a página pede um CPF válido, que **vale só para esta cobrança**. Não é gravado no cadastro (corrigido em 30/10/2026: antes gravava sem login).
  - Aluno menor sem responsável financeiro: a página pede ao espaço para cadastrar o responsável (a mesma regra do "Cobrar online").
  - Só as formas ligadas em Recebimentos online.
- **Um código válido por vez:** ao gerar um novo, os códigos em aberto da cobrança são cancelados também no Asaas (senão o antigo ainda poderia ser pago); falha no Asaas fica marcada para a rotina de hora em hora tentar de novo. Se o código novo não for gravado no banco, ele é cancelado no Asaas, para não ficar órfão.
- **Dados mascarados (decisão do usuário, 30/10/2026):** o servidor manda só o nome mascarado do aluno e de quem paga ("Ana S. L.") e o CPF mascarado ("***.982.247-**"), como em toda rota pública (doc `product/24` §6).
- **Cálculo de Tarifas e Repasse:** Os valores por método consideram a taxa do gateway e split do GestaraHub, calculando o acréscimo se o repasse de taxas estiver configurado.
- **Emissão na hora:**
  - **Pix:** Gera o QR Code com código Copia e Cola na hora e ativa verificação em tempo real (polling) para confirmar o pagamento assim que quitado.
  - **Cartão / Boleto:** Redireciona o pagador para o checkout seguro do parceiro.
- **Espaço sem recebimento online:** Se a subconta estiver inativa ou não configurada, o lembrete de cobrança não inclui link quebrado.

## 8. Ciclo de vida da subconta (desativar vs. encerrar)

- **Hoje (feito):** desligar **`Habilitar cobranças online`** (`onlinePayments.enabled = false`) em **Recebimentos online → Configurações** (`online-payments-settings-tab.tsx`) interrompe novas cobranças online e oculta links nos lembretes/fatura pública, mantendo `gateway_account_id`, `gateway_wallet_id` e `gateway_api_key` em `organizations` caso o espaço volte a usar. **Não existe** ação no app nem no `apps/admin` para apagar a subconta no Asaas.
- **Encerramento definitivo no Asaas (guardado para depois):** nossas subcontas seguem o modelo **não-BaaS** ([`../product/27-juridico-termos-e-identificacao.md`](../product/27-juridico-termos-e-identificacao.md) item A2), no qual a API `DELETE /v3/accounts/{id}` só apaga contas criadas há menos de 48h e sem login (exigindo Whitelist de IP); fora disso, ou o encerramento acontece manualmente no painel web do Asaas ou exige migrar para White Label/BaaS (`DELETE /v3/myAccount`). **No BaaS (resposta do gerente de contas, 07/12/2026):** o titular não tem painel, então o encerramento é pela API da própria subconta: `DELETE /v3/myAccount/` com a chave da subconta que será encerrada e o motivo no corpo (a resposta diz `reason`; a doc 24 §7.1 diz `removeReason`, conferir no sandbox). A taxa de criação de R$ 12,90 não volta, mesmo se a conta for apagada logo depois. Os pré-requisitos completos (saldo zerado, cancelamento de cobranças `awaiting`, checagem de chargebacks, retenção BACEN e atualizações nos termos) estão especificados em [`../product/24-diretrizes-exclusao-e-lgpd.md`](../product/24-diretrizes-exclusao-e-lgpd.md) §7.

## 9. Conta de recebimento 100% no GestaraHub (BaaS)

Data: 04/12/2026. Status: Proposta (aprovada pelo dono para fazer quando o Asaas liberar o BaaS). Código afetado: `services/onlinePayments/` (`subaccountActions.ts`, `accountStatus.ts`, `balanceActions.ts`, `apiKeyHealth.ts`), `lib/asaas/client.ts`, `app/api/webhooks/asaas/route.ts`, `features/online-payments/components/` (`account-readiness-card.tsx`, `asaas-access-guide.tsx`, `subaccount-transfer-dialog.tsx`, `api-key-invalid-card.tsx`), `features/turmas/components/refund-charge-dialog.tsx`, `apps/admin`.

> Fontes (doc do Asaas, consultada em 04/12/2026 pelo MCP): "Criação de subcontas com o BaaS do Asaas", "BaaS (Banking As A Service) com o Asaas", "Onboarding e envio de documentos via link", "Eventos para verificar situação da conta", "Mecanismo para validação de saque via webhooks", "Automatizar saques via IPs autorizados (evento crítico)", "Gerenciamento das chaves de API de subcontas" e o endpoint `GET /v3/pix/addressKeys/external`. A homologação (selo, suporte e cláusula modelo) está no [product/19](../product/19-levantamento-pagamentos.md), "Homologação BaaS do Asaas".

### Contexto

Hoje as subcontas são do modelo **padrão**: o Asaas manda o e-mail "Bem-vindo ao Asaas", o titular cria senha, entra no site ou app do Asaas, envia os documentos lá dentro e confirma cada saque e estorno com o código por SMS (evento crítico). O GestaraHub só mostra a situação (cartão "Deixe sua conta pronta") e leva a pessoa ao Asaas em quatro pontos: senha, documentos, saque/estorno e chave de API desabilitada.

No **BaaS** o titular não tem acesso ao Asaas (nem site, nem app) e não recebe nenhuma comunicação do Asaas: tudo é operado pelo GestaraHub pela API. O modelo é habilitado pelo gerente de contas na conta principal; criar pela API sem isso continua gerando subconta padrão. Além disso, depois do período de avaliação regulatória, a chave de API da subconta só continua disponível para operações BaaS (ou filiais com o mesmo CNPJ), e toda a integração usa essa chave: ficar no padrão não é opção.

### O que muda em cada ponto

| Hoje no Asaas | No BaaS, dentro do GestaraHub |
| --- | --- |
| **Senha** (e-mail de boas-vindas, link de 10 minutos) | Deixa de existir. Sai o passo "Crie a senha no Asaas" do cartão e o guia de acesso (`asaas-access-guide.tsx`), só para subcontas BaaS. |
| **Documentos** | Regra do Asaas, obrigatória: documento com `onboardingUrl` (identidade e selfie) abre o link hospedado pelo Asaas, sem login, pelo nosso botão; nunca enviar esse documento pela API. Documento sem `onboardingUrl` (grupos `CUSTOM`, extras de associação) é enviado por upload na nossa tela (`POST /v3/myAccount/documents/{id}`, um arquivo por grupo; reenviar substitui). Esperar 15 s depois de criar a conta antes de consultar `GET /v3/myAccount/documents`. Link reprovado gera link novo: sempre reler os documentos. Situação pelos avisos `ACCOUNT_STATUS_*` (já tratados); aprovado quando `general = APPROVED`. LGPD: arquivo passa pelo servidor direto para o Asaas, sem guardar. |
| **Saque e estorno** (código por SMS no Asaas) | Ver "Verificação do saque", abaixo. |
| **Chave de API** (titular gera em Integrações) | A conta principal cria, lista e apaga as chaves da subconta (`/v3/accounts/{id}/accessTokens`) pelo `apps/admin`: liberar o acesso no painel do Asaas (dura 2 h), whitelist de IP ligada, criar a nova, gravar no cofre, conferir com um uso e só então apagar a antiga. No BaaS a chave não é desabilitada por 3 meses sem uso, mas ainda expira: seguir tratando `ACCESS_TOKEN_*`. |
| **Confirmação anual dos dados comerciais** | Hoje sem tela. Ao receber `ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIRING_SOON`, pedir ao titular que confirme ou corrija os dados no GestaraHub e enviar `POST /v3/myAccount/commercialInfo` (todos os campos, `incomeValue` obrigatório). Tratar `..._EXPIRED` mesmo com `general = APPROVED`. |

### Verificação do saque (três camadas)

Fluxo: escola pede o saque → confirma com o segundo fator → GestaraHub registra o pedido e chama o Asaas pelo IP fixo → Asaas pergunta ao webhook de validação → GestaraHub confere e responde → Pix sai. O estorno ao aluno segue o mesmo caminho.

1. **Segundo fator do GestaraHub**, antes de chamar o Asaas: TOTP ou código por e-mail (doc 17), no lugar do SMS do Asaas.
2. **Whitelist de IP com o evento crítico desligado** (Integrações > Mecanismos de segurança, opção "Evento crítico em requisições de saque" = Desativado): saque vindo do nosso IP é executado sem aprovação manual; vindo de outro IP, recusado. Exige **IP fixo de saída** (a Vercel só tem no Enterprise, Secure Compute). Caminho proposto: proxy pequeno com IP fixo só para saque, estorno e chaves.
3. **Webhook de validação de saque** na conta principal (vale para as subcontas, BaaS ou não): uns 5 s depois do pedido o Asaas manda `POST` com `type` (`TRANSFER`, `PIX_REFUND`, e opcionalmente `PAYMENT_SPLIT`) e o objeto da operação. Validar o header `asaas-access-token`, achar o pedido que registramos (id, valor, destino), responder `{"status":"APPROVED"}` ou `{"status":"REFUSED","refuseReason":"..."}`. Três falhas ou resposta inválida cancelam a operação. Não ligar a validação de `PAYMENT_SPLIT` sem cuidado: recusa ou falha devolve o split à origem e cancela a nossa taxa. Guardar cada decisão (idempotência pelo id).

### Como ficou: webhook de validação e pausa de contas novas (07/12/2026)

**Webhook de validação de saque (passo 4 da ordem, sem IP fixo).**
- **Registro antes de pedir:** saque (`balanceActions.ts`) e estorno (`refundActions.ts`) gravam a saída em `gateway_outflows` (migração 112, só servidor) antes de chamar o Asaas; sem gravar, não pedem. O id da transferência entra com a resposta; o do estorno Pix entra na primeira validação. Asaas recusou: o registro vira `failed`.
- **Rota:** `POST /api/webhooks/asaas/withdrawal-validation`, token `ASAAS_WITHDRAWAL_VALIDATION_TOKEN` no cabeçalho `asaas-access-token`. Sem o token configurado responde 503 (nunca aprova). Banco fora: 500, o Asaas tenta de novo até 3 vezes.
- **Regra** (`withdrawalValidationRules.ts`, testada): `TRANSFER` e `PIX_REFUND` só são aprovados com registro do GestaraHub, mesmo valor e mesmo destino (chave Pix comparada sem caixa e com ou sem o 55; estorno pelo pagamento). Sem o id ainda gravado, casa por tipo, valor e destino num pedido de até 10 minutos, só se houver um. `PAYMENT_SPLIT` só para a carteira do GestaraHub (`ASAAS_MASTER_WALLET_ID`). `BILL`, `PIX_QR_CODE`, recarga e o resto: recusados. Toda recusa vira o erro `asaas.saida-recusada` (pode ser a chave usada fora do app).
- **Tela:** com o token configurado, o saque não mostra mais "Aguardando sua confirmação" no Asaas (`awaitsConfirmation`). O estorno continua avisando se o próprio Asaas responder `AWAITING_CRITICAL_ACTION_AUTHORIZATION`.
- **Para ligar (ordem):** (1) `ASAAS_WITHDRAWAL_VALIDATION_TOKEN` na Vercel e deploy com a migração 112; (2) no Asaas da conta principal, Integrações > Mecanismos de segurança: URL `https://gestarahub.com.br/api/webhooks/asaas/withdrawal-validation`, e-mail de erro e o mesmo token; marcar "estornos Pix"; **não** marcar "operações pela interface" (o saque feito no site do Asaas não tem registro e seria recusado) nem "Splits de Pagamento"; (3) um saque pequeno de teste.

**Código antes de tirar dinheiro (camada 1, 07/12/2026).** Saque e estorno de verdade (subconta real e `ASAAS_API_KEY`) só chamam o Asaas com um código conferido no servidor, porque o webhook de validação dispensa o SMS do Asaas: sem o código, quem tivesse a sessão aberta sacaria sem mais nada.
- **Qual código:** quem tem o aplicativo autenticador ligado usa o app (com "Receber por e-mail" ao lado); os outros recebem o código no e-mail da conta, sem configurar nada (propósito `money_out` em `two_factor_email_codes`, migração 114). O e-mail diz o que está sendo confirmado ("o saque de R$ 150,00"). O "lembrar este aparelho" do login não vale aqui; cada saque pede um código.
- **Servidor:** `moneyOutCode.ts` (`checkMoneyOutCode`, mesmo limite do login: 6 tentativas em 5 minutos) e `moneyOutCodeActions.ts` (`startMoneyOutCodeAction`, `sendMoneyOutEmailCodeAction`; demonstração e mock respondem "sem código"). No saque, o código é conferido antes das travas de pedido em dobro, para o código errado não prender a nova tentativa. Código errado não grava nada em `gateway_outflows`.
- **Tela:** `MoneyOutCodeStep` (feature online-payments) na gaveta do saque e na do estorno, depois da confirmação do estorno: campo de 6 números, reenviar com espera e, para quem usou e-mail, o convite para ligar o aplicativo em Segurança.

**Saques no Histórico e no Extrato (07/12/2026).** A aba "Saques" saiu: os saques entram no Histórico de movimentações entre os recebimentos, pela data, com "Pedido por" (nome de quem pediu, do `gateway_outflows`), situação e comprovante no ⋮. Filtro de forma "Saques"; a situação vale para eles (concluído = Pagas, agendado ou em processamento = Aguardando, cancelado ou com falha = Canceladas); a busca acha pelo nome de quem pediu; o resumo soma "sacado". A situação e o comprovante vêm do Asaas (`transferHistory.ts`, até 500 saques, cache de 20 s por espaço, limpo a cada saque novo); a intercalação com a paginação do banco é pura e testada (`transferHistoryRules.ts`: posição de cada recebimento pelos instantes de toda a lista, depois só a faixa da página). Saque de antes do registro só tem o dia (sem hora, "Sem registro de quem pediu"). Cor da saída: índigo (círculo do ícone, selo "Saque Pix", valor e "sacado" no resumo), longe do verde de entrada, do vermelho de erro, do âmbar de atenção, do azul-claro de aguardando e do violeta de estorno; só esses pontos, nunca a linha inteira. Saque esperando confirmação segue em âmbar e cancelado ou com falha em rosa, com o valor riscado. O Extrato em PDF e CSV ganhou a tabela Saques, o indicador Sacado e o Resumo do mês (doc 18).

**Pausa de contas novas.** Interruptor da plataforma em `platform.settings` (`online_payments.new_accounts_enabled`, ligado por padrão), trocado no painel admin em Configurações > Botões de emergência > "Novas contas de recebimento" (doc 26 §22; permissão `settings:manage`, com confirmação e Auditoria). Pausado: o "Ativar conta de recebimento" fica indisponível, com o aviso âmbar "Ativação pausada por pouco tempo" acima do botão (doc 26 §22, "Aviso nas telas"), e `setupSubaccountAction` recusa no servidor (`newAccountsSwitch.ts`, lido por `platform_switches()` com cache de 30 s; sem conseguir ler, trata como pausado). Quem já tem conta não muda nada. Serve para segurar novas subcontas até o BaaS sair, porque a conta padrão aberta agora não migra e custaria outra taxa.

### Chave Pix de saque no nome do titular

O saque só vai para uma chave Pix do próprio titular da subconta. Hoje não conferimos (`balanceActions.ts`).

1. **Cadastro da chave de saque (uma vez):** consultar `GET /v3/pix/addressKeys/external?type=...&key=...` (diretório do Pix, sem mover dinheiro), que devolve `owner.name`, `owner.cpfCnpj` e o banco. Mostrar "Chave de {nome}, {documento}, {banco}. É sua?". Regra: **CNPJ** igual ao da subconta; **CPF** vem mascarado (`***.202.745-**`), então comparar os 6 dígitos visíveis e o nome (sem acento, sem caixa). Diferente: recusar com "A chave precisa estar no nome do titular da conta". Igual: salvar como chave verificada.
2. **Saque:** só para a chave verificada, sem campo livre.
3. **Troca da chave:** segundo fator, nova consulta, e-mail ao titular avisando a troca e saques bloqueados por 24 h depois dela.
4. **Conferência final** no webhook de validação: `transfer.bankAccount.ownerName`/`cpfCnpj` contra o titular e a chave salva; divergiu, `REFUSED`.

### Antes de construir (perguntar ao Asaas e testar no sandbox)

- [ ] Gerente de contas: BaaS habilitado na conta principal (e no sandbox, pelo suporte). **07/12/2026:** homologação em análise (chamado 2156392); depois vem o contrato, em até 6 dias úteis sem ajustes no app. Período de avaliação de 25/11/2026 a 24/01/2027.
- [x] Gerente de contas: as subcontas padrão já abertas podem virar BaaS? **Não (07/12/2026).** Continuam com acesso ao painel do Asaas; para virar BaaS é preciso apagar e criar de novo, pagando os R$ 12,90 outra vez. O código decide por subconta (passo 1 da ordem). **Ainda perguntar:** depois de 24/01/2027, a chave de uma subconta padrão continua valendo? (O Contexto acima diz que, passada a avaliação, a chave só serve para operações BaaS.)
- [x] Gerente de contas: a whitelist e o "evento crítico desligado" da conta principal valem para as subcontas? **Sim (07/12/2026),** e o webhook de validação de saque também: configurado na conta principal, as saídas das subcontas passam por ele. **O webhook sozinho dispensa o código** (Token App ou SMS) nas saídas pedidas pela API, sem IP fixo. A whitelist só continua obrigatória para criar e gerenciar chaves de subconta.
- [x] Gerente de contas: dá para deixar liberado de vez o gerenciamento de chaves de subconta? **Não (07/12/2026):** exige 2FA para ativar, whitelist de IP na conta principal e expira em 2 horas; cada geração pede liberar de novo em Integrações > Chaves de API > Gerenciamento de Chaves de API de Subcontas. A chave só expira parada (desativada aos 3 meses, revogada aos 6); em uso, o último uso se renova e ela não expira. A nossa rotina semanal (`keepSpaceApiKeyAlive`) já cobre isso.
- [ ] Sandbox: `addressKeys/external` devolve o CNPJ completo ou mascarado? O `owner.name` de PJ é a razão social ou o nome fantasia?
- [ ] Decidir o IP fixo (proxy próprio, serviço pago ou Enterprise da Vercel). Desde 07/12/2026 só é preciso para as chaves de subconta pelo admin; saque e estorno sem código saem só com o webhook de validação.

### Ordem sugerida

1. Marcar a subconta como BaaS (campo novo, para conviver com as padrão) e tirar o passo da senha e o guia de acesso para elas.
2. Documentos: link do Asaas e upload pela API para os grupos sem link, com a espera de 15 s.
3. Chave Pix de saque verificada (cadastro, troca e bloqueio de 24 h). Não depende do IP fixo e vale já para as subcontas padrão.
4. ~~Webhook de validação de saque na conta principal~~ **Feito no código em 07/12/2026** ("Como ficou", acima); falta ligar no Asaas. Vale para toda saída pedida pela API de todas as subcontas, então a rota precisa estar no ar antes de ligar (três falhas cancelam a operação).
5. Chaves da subconta pelo `apps/admin` (substitui o roteiro manual de "Gerar chave nova").
6. Tela de confirmação anual dos dados comerciais.
