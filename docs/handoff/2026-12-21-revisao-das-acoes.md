# Revisão das ações do servidor (21/12/2026)

Depois das quatro contas de e-mail descartável que testaram o servidor por fora das telas (`docs/pendencias.md`, "Contas de e-mail descartável"), todas as ações do servidor (`"use server"`), rotas `/api` e webhooks foram revistas em três áreas: dinheiro, acesso e o resto. Ação do servidor é um endereço público: qualquer pessoa logada chama com os dados que quiser, então o servidor confere tipo, tamanho, permissão e espaço de tudo que chega.

Nada foi publicado nem commitado. Migrações novas: **135** e **136**, só no banco local (rodar `supabase db push --workdir apps` na publicação).

## 1. Corrigido

### Dinheiro

| Achado | Correção | Onde |
| --- | --- | --- |
| O segredo do webhook do Asaas é o mesmo em todas as subcontas, e quem tem a chave de uma subconta pode apontar o webhook para si e ler o segredo. Com ele, um aviso falso do plano renovava o Pro com a data do aviso, ou devolvia outro espaço ao Grátis e cancelava a assinatura dele | Avisos do plano (pago, em aberto, estorno, assinatura removida) agem só com o pagamento ou a assinatura lidos na conta principal; a situação do Asaas precisa confirmar o evento | `app/api/webhooks/asaas/route.ts` (`planPaymentOnAsaas`, `removedSubscriptionOnAsaas`) |
| Gravar código de pagamento aceitava id, valor, link e Pix do navegador: um gerente gravava o id de um pagamento de outro espaço (a baixa do outro falhava) ou um Pix próprio na página do aluno | O pagamento precisa existir na subconta do espaço e ser daquela cobrança (`externalReference`); valor, link e Pix vêm do Asaas. Código simulado só com o Asaas de testes. Índice único no id do parceiro (migração 135; conferido em produção: nenhum id repetido) | `onlinePayments/paymentRecordsActions.ts` (`confirmedGatewayData`) |
| Validação de saque casada só pelo valor e destino podia aprovar o pedido de outra subconta | Quando casa sem o id do Asaas, confere que a transferência existe na subconta do espaço | `onlinePayments/gatewayOutflows.ts` (`transferBelongsTo`), `getTransfer` em `lib/asaas/client.ts` |
| Configuração do pagamento online gravada pela tela trocava campos que só o servidor grava (taxas, encerramento) | Lista fechada de campos editáveis com o tipo de cada um; o resto fica como está no banco; conta encerrada não religa | `onlinePayments/onlineSettingsKeys.ts`, `world/tables.ts`, `subaccountActions.ts`, `signup-actions.ts` |
| Lista de recebimentos sem permissão (atendente e professor viam os valores) e sem conferir o pedido | Pede `finance:view`, como a tela; datas, situação, forma e página conferidas | `onlinePayments/receiptsActions.ts` |
| Saque com valor fracionado ou chave Pix fora de texto | Valor inteiro maior que zero e chave em texto de até 140 caracteres | `onlinePayments/balanceActions.ts` |

### Acesso

| Achado | Correção | Onde |
| --- | --- | --- |
| Trocar a senha pelo link não tirava quem já estava logado | Encerra as sessões, os aparelhos lembrados e as provas de segundo fator (função `end_user_sessions`, migração 136). A troca de e-mail já fazia isso | `server/passwordReset.ts` |
| Inativar pela edição não cancelava o convite, e o link antigo reativava a pessoa | Inativar cancela o convite; aceitar convite de pessoa inativa é recusado; o convite é usado uma vez só (marcado antes de criar a conta, devolvido se der erro) | `users/userRecordsActions.ts`, `users/acceptInvitationActions.ts` |
| Convites sem limite, e-mail sem formato, instrutor de outro espaço | 30 convites por hora por espaço; e-mail, nome, perfil e situação conferidos; instrutor precisa ser do espaço; reenviar recusa quem já ativou ou está inativo | `users/userActionsShared.ts` (`invalidUserPayload`, `inviteLimitReached`), `inviteActions.ts` |
| Texto ausente derrubava ações de login, cadastro, duas etapas e "Sair do espaço" com erro 500 | Lido como texto vazio, e a ação responde com a mensagem de sempre | `app/(auth)/*-actions.ts`, `users/leaveSpaceActions.ts` |
| Autorização de menor pelo link valia para qualquer aluno e pegava o IP do pedido | Só aluno marcado como pendente; IP do cabeçalho da Vercel; campos conferidos. O registro em papel não troca mais uma autorização dada pelo link | `legalConsent/minorConsentActions.ts` |

### Resto

| Achado | Correção | Onde |
| --- | --- | --- |
| Qualquer pessoa da equipe gravava eventos inventados na Auditoria, inclusive marcados como de segurança | Ação e tipo do alvo só da lista do contrato, mudanças com tamanho limitado, 300 eventos por pessoa a cada 10 minutos e sem a marca de segurança. O servidor grava pela `recordServerAuditLog` | `audit/auditLogBackend.ts`, `audit/auditLogWriter.ts` |
| Professor via e-mail, telefone e endereço da equipe | Sem `team:view`, a lista e a ficha vêm só com o nome | `catalog/teamActions.ts` (`visibleTo`) |

| Termos de uso exigidos só na tela: as contas de e-mail temporário criaram alunos e enviaram arquivos sem aceitar (a modal esconde a tela, mas as actions respondiam) | Visto em 22/12/2026. `requireTenant` lê `terms_accepted_at` e `terms_version`: sem o aceite da versão em vigor, toda server action é recusada ("Aceite os Termos de uso para continuar."), a gravação pela rota de leituras `/api/svc` também (`runInWorld`) e o envio de arquivo. As leituras da tela por trás da modal seguem; ao aceitar, a tela busca tudo de novo. Teste: `server/__tests__/termsRequired.db.test.ts` | `server/tenant.ts`, `world/runWorld.ts`, `api/attachments/route.ts` |

Corrigidos antes, no mesmo dia: dono se inativando ou o último dono rebaixado, anexo com tipo trocado, mensagem de suporte vazia e erro 401/403 contado como erro do sistema.

## 2. Testes

Typecheck e lint limpos; `pnpm test` (1813 + 78); testes de banco das áreas mexidas (55, com o caso novo do pagamento de outra cobrança); `plan-webhook.test.ts` com o caso do aviso forjado. Sem teste novo ainda: convite de pessoa inativa, limite de convites, Auditoria com ação fora da lista e sessões encerradas depois da nova senha (`docs/pendencias.md`, "Testes deixados para o fim").

## 3. Ficou para depois

- **Segredo do webhook por subconta** (o certo de vez): cada subconta com o próprio token, por exemplo `HMAC(segredo, id da subconta)`, conferido pelo `account.id` do aviso. Pede recadastrar o webhook de todas as subcontas.
- Avisos de conta (situação, chave de API, saldo, transferência) ainda aceitam o `account.id` do aviso. Com o segredo por subconta isso fecha.
- Professor: as leituras pelo `/api/svc` (services) podem devolver contato da equipe por outro caminho; conferir com o recorte do professor.
- Emissão de certificado por GET (deveria ser só POST), download de anexo sem conferir permissão, `browserErrors` sem limite de tamanho, `/api/svc` sem limite de tamanho e profundidade.
- Suporte: tamanho de `origin` e `errorReference`, `kind` da lista, `threadId` como uuid e limite no "falar com a equipe"; `logHelpEventAction` sem conferir os campos.
- Login: bloqueio depois de muitas senhas erradas por e-mail; resposta do cadastro que revela nome pendente de outra pessoa.
- `forgetTrustedDeviceAction` e exclusão do espaço gravam Auditoria sem conferir se a linha mudou.

## 4. Para você decidir

- Gerente pode estornar pagamento online (hoje pode).
- O limite de tentativas deixa passar quando o banco falha (escolhido para não travar ninguém).
- Cobrança isenta ainda gera Pix.
- Link de autorização de menor: hoje é o id do aluno, sem prazo; um link com token e validade seria o certo.
