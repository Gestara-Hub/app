# Cadastro do aluno pelo link

Data: 26/12/2026 · Status: Decidido e implementado em 26/12/2026 (falta publicar e aplicar a migração 140) · Código: `services/clients/studentSignupRules.ts` (regras puras), `services/server/studentSignupLink.ts` (página pública), `services/clients/studentSignupLinkActions.ts` (equipe), `app/(marketing)/p/a/[code]/`, `features/clients/components/signup-link-dialog.tsx` e `signup-link-badge.tsx`, migração `20261226000140_student_signup_links.sql` · Testes: `services/__tests__/student-signup-rules.test.ts`

## Decisao

A equipe gera um link de uso único e manda pelo WhatsApp. A pessoa preenche os próprios dados (e os dos filhos, num link só) e o cadastro chega pronto para a cobrança online e para o envio automático. Base legal, aceites e travas seguem a inscrição de evento por link (doc [29](29-eventos-e-seminarios.md), P2, P4, P9 e P11) e as regras das páginas públicas (doc [24](24-diretrizes-exclusao-e-lgpd.md) §6).

## Contexto

Hoje a recepção digita a ficha e depois pede o CPF de quem paga, o responsável financeiro e a autorização do WhatsApp; sem eles a cobrança online trava ("peça ao espaço para cadastrar o responsável financeiro") e o automático não sai. Quem preenche o próprio dado erra menos, e a autorização dada pela própria pessoa vale mais que a marcada pela equipe (doc [27](27-juridico-termos-e-identificacao.md), M1).

## Escopo

### Fluxo
1. **Equipe:** em Alunos, o botão "Link de cadastro", ao lado de "+ Novo aluno" (quem tem `clients:manage`), abre a janela: "Gerar link", "Copiar link" e "Enviar pelo WhatsApp" (texto pronto) e os últimos 20 links com a situação e "Cancelar". Link de **uso único**, vale **3 dias**, cancelável. No Grátis, a janela mostra o cadeado do Plano Profissional.
2. **Pessoa** (`/p/a/<código>`, celular primeiro): nome e logo do espaço, sem dado de aluno. "Quem vai fazer aula?": "Eu", "Meu filho ou dependente" ou "Eu e meu dependente".
3. **Enviar:** a página mostra só "Cadastro enviado para {espaço}" e o link fecha.
4. **Equipe recebe:** no sino e no "Para fazer hoje", o grupo "cadastros novos pelo link" (48 h, abre a ficha; com o mesmo WhatsApp de outro aluno ativo, "Pode ser o mesmo que {nome}"), selo "Pelo link" na lista de alunos (`clients.signup_source = 'link'`), Auditoria com o autor "Cadastro pelo link". A equipe completa turma e plano.

### Campos

| Situação | Pede | Quem paga no Asaas (`resolveOnlinePayer`) |
| --- | --- | --- |
| Aluno adulto | Nome*, nascimento*, CPF, WhatsApp*, e-mail* | O próprio aluno |
| Aluno menor | Do aluno: nome* e nascimento*. Do responsável: nome*, CPF, WhatsApp*, e-mail* (entra como responsável financeiro) | O responsável |
| Irmãos | Responsável uma vez, "+ Adicionar outro aluno" (até 5), copiado em cada ficha | O mesmo responsável |

- **Nascimento obrigatório:** decide se é menor e quem paga.
- **CPF:** obrigatório quando o espaço tem pagamento online ativo; sem conta de recebimento, opcional (não pedir o que não se usa). Dígito verificador conferido; WhatsApp com DDD válido.
- **Endereço (opcional, decidido em 26/12/2026):** seção no fim, CEP preenche rua, bairro e cidade; falta número e complemento. No menor, é o do responsável; irmãos usam o mesmo. Não é exigido pela cobrança (Pix não usa; no cartão o Asaas pede o CEP na página dele; `customerAddress` manda só se houver). Vira obrigatório só se um dia houver NFS-e para alunos.
- **WhatsApp (decidido em 26/12/2026):** caixa separada, desmarcada, "Aceito receber avisos de {espaço} pelo WhatsApp, como lembretes de pagamento e de aula. Posso cancelar quando quiser." Grava `whatsappConsentStatus = granted` (o mesmo campo do cadastro pela equipe), com o autor "Cadastro pelo link" e a prova (data, IP, texto). Adulto autoriza para o número dele; no menor, o responsável para o número dele (quem recebe as cobranças). Não marcada: fica "não informado", como hoje.
- **Fora da primeira versão:** saúde e anamnese (dado sensível, consentimento destacado e anexo), foto e documentos, e adulto pago por outra pessoa (a regra de hoje cobra o adulto no próprio CPF).

### LGPD
1. **Base legal:** execução do contrato de matrícula. Aceite obrigatório "Li e aceito que {espaço} use estes dados para o cadastro" com o link da Privacidade. A prova (versão e texto do aceite, autorização do WhatsApp, data, IP e navegador) fica no próprio link, `student_signup_links.evidence`, junto com os alunos criados (`student_ids`); textos em `lib/student-signup-terms.ts`.
2. **Menor (art. 14):** aceite do responsável com o texto do termo do menor; nome digitado e hora como prova. Resolve o termo do menor no mesmo passo (`minorConsentStatus = confirmed_whatsapp`, com a prova).
3. **WhatsApp à parte**, opcional e desmarcado.
4. **Só o necessário:** CPF só com pagamento online ativo; endereço opcional; nada de saúde.
5. **Link sem dado pessoal:** não vem preenchido e não está preso a uma pessoa; repassado, o pior caso é um cadastro a mais.
6. **Só cria, nunca muda** (a exceção controlada da doc 24 §6, como o evento): telefone já cadastrado não revela nada e cria assim mesmo; só a equipe vê "pode ser o mesmo que Ana S.".
7. **Nada volta à tela** depois de enviar; CPF e telefone nunca são mostrados.
8. **Abuso:** Turnstile, campo-armadilha, limite por IP, tamanho dos campos, código aleatório.
9. **Retenção:** link sem uso, vencido ou cancelado há 7 dias é apagado (cron `student-signup-links-prune-daily`); link usado fica como prova enquanto o espaço existir e sai quando o espaço é excluído (gatilho `organizations_drop_signup_links`). Cadastro que não virou matrícula sai pela exclusão de sempre.
10. **Ligado:** o pedido "SAIR"/"PARAR" no WhatsApp já revoga a autorização (doc 27, M2, `services/communication/whatsappOptOut.ts`), também para quem autorizou pelo link.

### Recomendações (confirmadas pelo dono em 26/12/2026)
| # | Ponto | Decisão |
| --- | --- | --- |
| 1 | Entra direto ou espera aprovação | Direto, com a marca "Pelo link" (link de uso único gerado pela equipe) |
| 2 | Validade | 3 dias |
| 3 | Alunos por link | Até 5 |
| 4 | Plano | Profissional, como o link de evento: recurso pago `student_signup` (confere ao gerar o link, ao abrir a página e ao gravar) |

### Depois
- Link geral reutilizável (QR na recepção, bio do Instagram), junto com a página pública do espaço.
- "Atualizar meus dados" para quem já é aluno: mexe em cadastro existente, então vem pela área do aluno, com login (doc [23](23-area-do-aluno-e-professor.md)).
- Irmãos ligados entre si (hoje o responsável fica copiado em cada ficha, `StudentGuardian`).

## Como funciona por dentro
- **Gerar:** `createStudentSignupLinkAction` confere `clients:manage` e o plano, limita 60 links por espaço por hora e grava o código aleatório de 24 letras e números.
- **Abrir:** `loadPublicStudentSignup` mostra só o nome do espaço, se o CPF é obrigatório (pagamento online ativo) e, fechado, o motivo (usado, vencido, cancelado ou plano).
- **Enviar:** campo-armadilha, 10 envios por IP por hora, regras de `planStudentSignup`, Turnstile (ação `student_signup`), trava do link num `update` atômico (só um envio passa) e gravação pelo `clientsServiceImpl.create` de sempre. Falhou ao gravar: o link volta a valer.

## Alternativas
- **Formulário sem link (equipe digita tudo):** é o de hoje; o CPF e a autorização ficam para depois e travam a cobrança e o automático.
- **Link com o nome já preenchido pela equipe:** descartado, a página pública não recebe dado pessoal (doc 24 §6).
- **Um link por aluno, irmão em outro link:** descartado; o responsável repetiria os próprios dados.
