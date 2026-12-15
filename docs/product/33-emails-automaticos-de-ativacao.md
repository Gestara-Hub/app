# E-mails automáticos para quem criou a conta e parou

Data: 15/12/2026 · Status: Proposta (guardada para retomar; nada implementado, decisões em aberto no fim) · Código: ainda nada (partiria de `apps/web/src/app/api/cron/daily`, `features/onboarding/onboarding-steps.ts`, `packages/core/src/email-layouts.ts` e os Textos prontos do painel, [technical/26](../technical/26-painel-admin-gestarahub.md) §23 e §24) · Testes: nenhum

## Contexto

Há quem crie a conta e não cadastre mais nada, ou faça o tour inicial e pare por ali. Em 15/12/2026 o painel ganhou a "Mensagem ao dono", enviada à mão, um espaço por vez. A ideia é uma rotina que perceba quem parou e escreva sozinha.

O que já existe e serve de base: a rotina diária (`cron.daily`), que passa pelos espaços; os Textos prontos; o layout de carta (`renderTeamMessageEmail`); e o cálculo das etapas dos primeiros passos.

## Proposta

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

Na tela do espaço, os automáticos enviados, com data e etapa. No Início, quantos receberam e quantos avançaram depois.

### O que mudaria no sistema

Tabela de envios por espaço e etapa, um passo na `cron.daily`, ligação entre situação e Texto pronto, página de descadastro e o liga e desliga. O envio segue pelo SES.

## Cuidados ao retomar

- **Modalidade não conta como "cadastrou algo":** a configuração inicial já cria as modalidades. Por isso a segunda situação olha só turma e aluno.
- **Resposta por e-mail não chega ao sistema:** cai só na caixa de suporte (mantido assim em 15/12/2026). A sequência não para por ela; ou alguém marca o espaço à mão, ou se faz o recebimento de e-mail antes.
- **Link de cadastro:** até a release 2026.12.15-3, link usado ficava "revoked". Conferir se a conta existe pelo e-mail, não pela situação do link.
- **Quem pediu o link e não criou a conta não tem espaço:** não há conversa no Suporte nem fuso, e o registro de envio precisa ser pelo e-mail.
- **Horário da rotina:** conferir a que horas a `cron.daily` roda em cada fuso antes de prometer "de manhã".
- **Jurídico:** avaliar se o envio e o descadastro precisam entrar na Privacidade.

## Decisões em aberto

1. **Assinatura:** "Marcello · GestaraHub" (mais pessoal) ou "Equipe GestaraHub"?
2. **Ritmo:** 3 e-mails (dias 1, 4 e 10) ou só 2?
3. **Link não usado:** o lembrete entra, mesmo sem a pessoa ter criado a conta?
4. **Entrega:** começar só por "não cadastrou nada" e "parou no meio", com o acompanhamento numa segunda etapa?
