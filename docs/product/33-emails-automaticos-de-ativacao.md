# E-mails automáticos para quem criou a conta e parou

Data: 15/12/2026 · Status: Primeira entrega feita e **desligada** (textos aprovados em 15/12/2026; falta publicar e ligar no painel) · Código: `packages/core/src/activation-emails.ts` (quem recebe e textos), `apps/admin/src/lib/server/activation-emails.ts`, `apps/admin/src/app/api/cron/activation`, `apps/web/src/app/(marketing)/p/dicas` · Migração: `20261215000130_activation_emails.sql` · Testes: `packages/core/test/activation-emails.test.ts`, `apps/admin/src/lib/server/activation-emails.db.test.ts`

## Como ficou (primeira entrega, 15/12/2026)

Esta seção vale sobre a proposta original, mantida abaixo como histórico e para as próximas etapas.

| Situação | Como reconhece | Quando escreve |
| --- | --- | --- |
| Não cadastrou nada | Nenhuma turma e nenhum aluno | 1º dia útil depois de criar (ou depois do último plano ou pacote) |
| Parou no meio | Falta a turma, os alunos ou a matrícula | 3 dias sem turma, aluno, plano ou pacote novo |

- **Ritmo:** no máximo 2 por espaço, com pelo menos 4 dias entre eles. Dia útil, 9h de Brasília (cron do painel na Vercel). Nenhum texto se repete.
- **3 textos, cada um com um motivo** (eram 8, reduzidos em 15/12/2026 por ficarem parecidos): **boas-vindas** (comece pequeno), **o próximo passo** (só mudam a frase e o botão: turma, alunos ou matrícula) e **uma pergunta** ("O que faltou para você?", só com o botão Fale com a gente, avisa que é o último). Todos levam o botão **Fale com a gente**, que abre o sistema já na conversa com a equipe (`/dashboard?support=1`, `@gestarahub/core/support-link`). O link sobrevive ao login e à configuração inicial. As boas-vindas também citam a Ajuda.
- **Ordem:** quem não cadastrou nada recebe as boas-vindas; se começar e parar, o próximo passo; se seguir parado, a pergunta. Quem já tinha começado recebe o próximo passo e depois a pergunta.
- **Para sozinho** com a primeira matrícula, com qualquer conversa no suporte (a pessoa escreveu em "Fale com a gente" ou a equipe mandou a Mensagem ao dono) e 30 dias depois de criado o espaço. Resposta por e-mail cai só na caixa de suporte e não para: nesse caso, usar "Parar automáticos".
- **Só espaços novos:** vale a data da primeira vez que foi ligado. Fora: agendamento, inativo, em exclusão, sem dono e e-mail de teste.
- **E-mail:** carta da família 4, com botão para a tela do passo (menos na pergunta). Sai de "Nome · GestaraHub" com o e-mail de suporte; o nome é o primeiro nome de quem ligou. Não abre conversa no suporte.
- **Textos no código:** escritos em "curso" nas áreas que começam por curso. Não usam os Textos prontos, porque mudam conforme o passo que falta.
- **Controles:** Configurações do painel, "E-mails automáticos de início" (ligar, desligar e "Ver os textos"); "Parar automáticos" na aba E-mails do espaço; link "Não quero receber estas dicas" no rodapé, em página pública com botão de confirmar e sem dado do espaço. O pedido do dono vale sempre: a equipe não desfaz.
- **Registro:** cada envio aparece na aba E-mails do espaço e na tela E-mails como "Dica automática de início" ([technical/34](../technical/34-registro-de-emails-enviados.md)). A linha em `platform.activation_emails` é gravada antes do envio, para nunca repetir; recusa do SES conta como tentativa.

**Para ligar:** migrações 129 e 130 em produção, publicar app e painel e clicar em "Ligar". Antes, fazer a etapa 2 do registro de envios (devolvido e spam).

**Ficou para depois:** lembrete do link de cadastro não usado, números de quantos avançaram depois do e-mail e textos editáveis no painel.

## Contexto

Há quem crie a conta e não cadastre mais nada, ou faça o tour inicial e pare por ali. Em 15/12/2026 o painel ganhou a "Mensagem ao dono", enviada à mão, um espaço por vez. A ideia é uma rotina que perceba quem parou e escreva sozinha.

O que já existe e serve de base: a rotina diária (`cron.daily`), que passa pelos espaços; os Textos prontos; o layout de carta (`renderTeamMessageEmail`); e o cálculo das etapas dos primeiros passos.

## Proposta original

### Como reconhecer quem parou

Pelo que foi cadastrado, não pelo tour: o progresso do tour fica só no navegador da pessoa. As etapas dos primeiros passos saem dos dados do espaço, e a montagem (`onboarding-steps.ts`) é uma função pura que o servidor pode reaproveitar.

| Situação | Como reconhecer | Quando escrever |
| --- | --- | --- |
| Pediu o link e não criou a conta | Link de cadastro vencido ou pendente, sem conta com aquele e-mail | 1 dia depois, uma vez só |
| Criou o espaço e não cadastrou nada | Nenhuma turma e nenhum aluno | 1 dia depois |
| Começou e parou no meio | Tem algum cadastro, mas falta turma, aluno ou matrícula | 3 dias sem acesso |
| Terminou os primeiros passos | Turma com aluno matriculado | Sai da sequência; no máximo um "próximos passos" |

### Sequência

- No máximo 3 e-mails por espaço (sugestão: dias 1, 4 e 10), cada um uma vez só, garantido por um registro único por espaço e etapa.
- Para quando o espaço avança de etapa, alguém volta a entrar, o dono responde pelo "Fale com a gente" ou a equipe manda uma Mensagem ao dono.
- Dia útil, de manhã, no fuso do espaço.

### Texto e resposta

- Cada situação usa um Texto pronto, trocável pela equipe, e cita a etapa em que a pessoa parou, com o link da tela.
- Cada e-mail abre uma conversa no Suporte marcada como "Automática", fora da fila até o dono responder.

### Controles

- Liga e desliga geral em Configurações do painel e "Não enviar automáticos" por espaço.
- Link "Não quero receber estas dicas" no e-mail: página pública, sem login e sem dado pessoal.
- Ficam de fora espaço inativo, em exclusão, de demonstração e dono que pediu para não receber.

### Acompanhamento

Na tela do espaço, os automáticos enviados, com data e etapa: a aba "E-mails" já existe desde 15/12/2026 ([technical/34](../technical/34-registro-de-emails-enviados.md)) e basta um tipo novo. No Início, quantos receberam e quantos avançaram depois.

### O que mudaria no sistema

Tabela de envios por espaço e etapa, um passo na `cron.daily`, ligação entre situação e Texto pronto, página de descadastro e o liga e desliga. O envio segue pelo SES.

## Cuidados ao retomar

- **Modalidade não conta como "cadastrou algo":** a configuração inicial já cria as modalidades. Por isso a segunda situação olha só turma e aluno.
- **Resposta por e-mail não chega ao sistema:** cai só na caixa de suporte (mantido assim em 15/12/2026). A sequência não para por ela; ou alguém marca o espaço à mão, ou se faz o recebimento de e-mail antes.
- **Link de cadastro:** até a release 2026.12.15-3, link usado ficava "revoked". Conferir se a conta existe pelo e-mail, não pela situação do link.
- **Quem pediu o link e não criou a conta não tem espaço:** não há conversa no Suporte nem fuso, e o registro de envio precisa ser pelo e-mail.
- **Horário da rotina:** conferir a que horas a `cron.daily` roda em cada fuso antes de prometer "de manhã".
- **Jurídico:** avaliar se o envio e o descadastro precisam entrar na Privacidade.

## Decisões (resolvidas na primeira entrega)

1. **Assinatura:** o nome de quem ligou, com "Equipe GestaraHub" embaixo.
2. **Ritmo:** 2 e-mails.
3. **Link não usado:** fica para depois.
4. **Entrega:** só as duas situações; o acompanhamento com números fica para depois.
