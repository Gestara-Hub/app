# Registro dos e-mails enviados

Data: 15/12/2026 · Status: Etapa 1 feita (enviado ou falhou); etapa 2 (entregue, devolvido, spam) pendente · Código: `packages/core/src/email-log.ts`, `apps/web/src/lib/email/email-log.ts`, `apps/admin/src/lib/server/email-log.ts`, `apps/admin/src/app/(panel)/emails` · Migração: `20261215000129_email_log.sql` · Testes: `packages/core/test/email-log.test.ts`, `apps/web/src/lib/email/__tests__/emailLog.db.test.ts`, `apps/admin/src/lib/email-filters.test.ts`

## Contexto

Nenhum envio ficava registrado. Para saber o que a primeira usuária real tinha recebido, foi preciso deduzir pelos rastros de várias tabelas (links, códigos, convites), sem saber se o envio tinha dado certo.

## Como funciona

Todo e-mail do app e do painel sai por `sendSesEmail`. Logo depois da resposta do Amazon SES, quem enviou grava uma linha em `public.email_log` com `recordEmail`.

| Guarda | Não guarda |
| --- | --- |
| Data, tipo, assunto, para quem, espaço, resultado (`sent` ou `failed`), motivo da falha, id do envio no SES e origem (app ou painel) | Texto do e-mail, links e códigos |

- **Tipos:** lista única em `EMAIL_KINDS`, com o nome em português. Tipo novo de e-mail entra ali; `internal` marca o que vai para a equipe (aviso de chamado, resumos, contabilidade, convite do painel).
- **Endereço mascarado:** ingresso de evento vai para aluno ou público, então só entra "an***@gmail.com", também no motivo da falha.
- **Espaço:** vem de quem chamou (rotina, webhook, rota pública) ou da sessão da requisição. Link de cadastro, nova senha e código do login ficam sem espaço.
- **Falha ao registrar** não atrapalha o envio: espera no máximo 3 segundos e vai para o registro de erros (no aviso de erros, só para o console, para não gerar outro aviso).
- **Desenvolvimento sem chave do SES:** nada é enviado, nada é registrado.

## Onde se vê (painel)

- **E-mails** (`/emails`, menu Operação, `support:view`): busca por e-mail, assunto ou espaço, com filtros de tipo, resultado e período.
- **Aba "E-mails" do espaço:** os envios do espaço e os sem espaço mandados a quem é usuário dele, como o link de cadastro. Os avisos à equipe ficam fora.
- **Leitura da lista (22/12/2026):** agrupada por dia ("Hoje", "Ontem", "18/12") com a hora exata de Brasília (`lib/email-days.ts`); duas linhas por e-mail (assunto; tipo, destinatário, espaço e hora); etiqueta só para "Falhou" e "E-mail temporário" (mesma lista do cadastro); espaço sem nome aparece como "Espaço sem nome (código curto)".
- **Atalhos (22/12/2026):** "Só problemas" com a contagem de falhas, uma etiqueta por tipo com a contagem no período (um pico de códigos ou trocas de e-mail é sinal de abuso) e o filtro por espaço (`?space=`, com o mesmo recorte da aba do espaço).
- **Gaveta do envio (22/12/2026):** clicar na linha mostra destinatário, data e hora, resultado e motivo, espaço (com "Ver só os e-mails deste espaço"), quem enviou (app ou painel) e o código do envio no SES. O texto do e-mail não fica guardado, de propósito: tem dados pessoais. Quem disparou (pessoa) não é gravado.

## Guarda e acesso

- 180 dias (`email-log-prune-daily`, pg_cron, 03:50 de Brasília).
- "Excluir de vez" apaga os envios do espaço e os sem espaço de quem só estava nele.
- `anon` e `authenticated` não leem nem gravam. O painel (`platform_app`) lê a tabela e grava pela função `platform.record_email`.

## Limites

- **Enviado não é entregue:** quer dizer que o SES aceitou a mensagem.
- Só há registro a partir da publicação desta versão.

## Etapa 2: entregue, devolvido e spam

O SES já avisa devolução e reclamação por SNS, mas nada chega ao nosso banco. Falta uma rota que confira a assinatura do SNS e atualize a linha pelo `ses_message_id`, o evento de entrega ligado no configuration set e a assinatura do tópico na AWS (pelo dono). Fazer antes de ligar os e-mails automáticos ([product/33](../product/33-emails-automaticos-de-ativacao.md)), para não insistir com quem devolve ou marca como spam. Abertura de e-mail fica fora: é pouco confiável e invade a privacidade.
