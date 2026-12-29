# Changelog técnico

Gerado por `pnpm release:prepare` a partir dos commits (doc technical/27). As novidades para quem usa ficam em `apps/web/src/features/releases/release-notes.ts`.

## 2026.12.29 (2026-12-29)

Desde v2026.12.28.

### Manutenção

- instruções para agentes geradas pelo Next.js

### Correções

- dashboard: link dos lembretes com o nome da tela que abre

### Novo

- privacy: respostas da pesquisa na exportação dos dados do espaço
- communication: pesquisa de satisfação com NPS no Pro
- security: registros de acesso por 6 meses e auditoria que só acrescenta
- payments: guarda a chave da subconta no Vault (etapa 1)
- clients: chamar ex-aluno de volta no Pro

### Documentação

- regras de desenvolvimento seguro (proposta)
- privacy: completa a lista de fornecedores da Política de Privacidade

### Outros

- restringe as permissões do CI a leitura

## 2026.12.28 (2026-12-28)

Desde v2026.12.26.

### Manutenção

- deps: atualiza Next.js para 16.5.3 e demais dependências

### Testes

- e2e: alinha os testes às telas atuais e a ida e volta ao que o servidor grava

### Outros

- varredura semanal de falhas nas dependências

## 2026.12.26 (2026-12-26)

Desde v2026.12.24.

### Novo

- clients: aluno em risco no Pro
- dashboard: cartão "O Pro trabalhou por você" no Início
- communication: automáticos de falta, pacote acabando e evento amanhã no Pro
- clients: cadastro do aluno pelo link

### Documentação

- product: foco no pequeno e médio, Expansão e várias unidades congeladas

## 2026.12.24 (2026-12-24)

Desde v2026.12.23-4.

### Novo

- admin: sessão cai com 12 horas sem uso e no máximo em 7 dias

## 2026.12.23-4 (2026-12-23)

Desde v2026.12.23-3.

### Novo

- documentos: cabeçalho timbrado, marca no rodapé e relatórios mais legíveis

## 2026.12.23-3 (2026-12-23)

Desde v2026.12.23-2.

### Correções

- documentos: logo de letras brancas na prévia do tema escuro

## 2026.12.23-2 (2026-12-23)

Desde v2026.12.23.

### Correções

- documentos: logo do GestaraHub menor no cabeçalho dos relatórios

## 2026.12.23 (2026-12-23)

Desde v2026.12.21-5.

### Correções

- marca: logo nova nos relatórios e no painel, faixa com as cinco cores

## 2026.12.21-5 (2026-12-21)

Desde v2026.12.21-4.

### Novo

- painel: tela de E-mails por dia, atalhos de filtro e gaveta do envio

## 2026.12.21-4 (2026-12-21)

Desde v2026.12.21-3.

### Correções

- anexos: arquivo do servidor exporta só funções assíncronas (build de produção)

## 2026.12.21-4 (2026-12-21)

Desde v2026.12.21-3.

### Correções

- anexos: arquivo do servidor exporta só funções assíncronas (build de produção)

## 2026.12.21-3 (2026-12-21)

Desde v2026.12.21-2.

### Documentação

- seguranca: quatro brechas fechadas e exclusão agendada

### Correções

- seguranca: limite que recusa com o banco fora, link do responsável assinado, token do Asaas por subconta e teto de arquivos
- layout: avisos do topo na largura do conteúdo
- painel: nomes das ações de bloqueio, exclusão por abuso e troca de e-mail na Auditoria

### Novo

- painel: etiqueta e aviso de exclusão agendada do espaço bloqueado

## 2026.12.21-2 (2026-12-21)

Desde v2026.12.21.

### Correções

- painel: etiqueta "Bloqueado por abuso" no lugar de "Inativo"
- cadastro: captcha na largura do formulário, acima do botão

## 2026.12.21 (2026-12-21)

Desde v2026.12.18.

### Documentação

- seguranca: captcha, recusas em série, tela Segurança e migrações em produção
- seguranca: revisão das ações, anexos, e-mail temporário e abuso

### Novo

- painel: tela Segurança, aba Atividade do espaço e suspeitos de abuso
- seguranca: captcha no cadastro, alerta de recusas e eventos de segurança
- painel: bloquear e excluir espaço por abuso, e-mail temporário marcado
- anexos: imagem regravada, PDF ativo recusado e download com permissão
- ajuda: artigo de Eventos e cadastro aberto pela busca já com o nome
- app: atalhos no ícone, tela "Sem internet", compartilhar e tela acesa
- turmas: lembrete de feriado com aula marcada e feriados estaduais
- admin: rodar rotina de novo, parâmetros do suporte e erro conhecido fora do resumo
- turmas: aula alterada só naquela data (horário e quem dá a aula)
- listas: item salvo entra direto na lista, sem reler
- recebimentos: avisos de dados da conta a confirmar e saldo bloqueado do Asaas

### Correções

- acesso: Termos de uso exigidos no servidor
- acesso: revisão das ações do servidor e e-mail temporário barrado
- pagamentos: avisos do Asaas reconsultados, código conferido e saque

### Manutenção

- mundo: esquema gerado com as colunas do bloqueio por abuso

### Reorganização

- turmas: slotsSummary em turma-copy, sem ciclo de importação
- web: auxiliares comuns, casca única das gavetas e páginas pelas entradas das áreas

### Outros

- botoes: botões de texto na altura padrão, sem tamanho próprio

### Desempenho

- recortes: lista de alunos do professor e ficha do aluno sem ler o espaço inteiro

## 2026.12.18 (2026-12-18)

Desde v2026.12.16-2.

### Novo

- assinatura: rotina diária desliga os avisos do Asaas ao cliente do plano

### Testes

- admin: mensagem da equipe cria o próprio admin no banco da CI

## 2026.12.16-2 (2026-12-16)

Desde v2026.12.16.

### Documentação

- pendencias: tira o que já foi feito e junta repetidos

### Testes

- e2e: atualiza os textos das mensagens, o histórico e os avisos do plano
- web: corrige testes instáveis e datas fixas
- admin: testes de banco do painel não enviam e-mail real

### Novo

- assinatura: link para os detalhes do plano na janela de pagamento
- pagamento: avisa o dono de saque que falhou e estorno negado

### Correções

- mundo: gravação do espaço não mexe na exclusão agendada

## 2026.12.16 (2026-12-16)

Desde v2026.12.15-8.

### Correções

- assinatura: paga a mensalidade em aberto mais antiga, com Pix na própria tela

## 2026.12.15-8 (2026-12-15)

Desde v2026.12.15-7.

### Novo

- admin: mensagem da equipe também para os gerentes do espaço

## 2026.12.15-7 (2026-12-15)

Desde v2026.12.15-6.

### Novo

- emails: automáticos assinados pela Equipe GestaraHub, com nome opcional

### Correções

- admin: textos prontos padrão oferecem ajuda por escrito, sem ligação

## 2026.12.15-6 (2026-12-15)

Desde v2026.12.15-5.

### Correções

- admin: painel não trava mais ao abrir Configurações

## 2026.12.15-5 (2026-12-15)

Desde v2026.12.15-4.

### Novo

- emails: e-mails automáticos de início, desligados por padrão
- support: Ajuda e Fale com a gente separados no menu, com link direto nos e-mails
- emails: registro dos e-mails enviados no painel

## 2026.12.15-4 (2026-12-15)

Desde v2026.12.15-3.

### Novo

- settings: baixar os dados do espaço pede o código
- auth: "Remover meu acesso" em Segurança, no lugar de "Sair deste espaço"
- admin: tela de textos prontos com padrões travados

### Correções

- settings: baixar dados e desfazer exclusão do espaço voltam a funcionar
- admin: trocar de aba não empilha histórico

### Documentação

- proposta dos e-mails automáticos de ativação e CI em pendências

## 2026.12.15-3 (2026-12-15)

Desde v2026.12.15-2.

### Novo

- admin: mensagem da equipe ao dono do espaço

### Correções

- auth: link de cadastro usado fica como consumido
- admin: painel lê as colunas da exclusão agendada

## 2026.12.15-2 (2026-12-15)

Desde v2026.12.15.

### Correções

- log: pedido de ação montado por robô vira aviso numa linha só

## 2026.12.15 (2026-12-15)

Desde v2026.12.10.

### Correções

- communication: ignorar avisos do WhatsApp de mensagens de outro ambiente

### Documentação

- zona de perigo, pendências e base da ajuda de 14/12

### Novo

- admin: pedidos da zona de perigo e excluir o espaço de vez
- settings: zona de perigo para encerrar a conta de recebimento e excluir o espaço
- auth: sair deste espaço pelo menu da conta
- users: trocar e-mail de conta ativada e página de e-mail perdido

## 2026.12.10 (2026-12-10)

Desde v2026.12.7-5.

### Documentação

- pendências, índice e base da ajuda de 10/12
- pendencias: cancelar turma feito, conferência de tela e teste instável do log
- pendencias: revisão de 08/12 conferida no código e em produção

### Novo

- communication: modelos próprios com botões e envio que não trava
- admin: links da Meta, ofertas e textos de contato no painel
- classes: dias sem aula (cancelar aula, pausa da turma, ausência, feriado e recesso)
- classes: cancelar turma encerra as matrículas e inativa numa ação só

### Reorganização

- online-payments: histórico de movimentações mais limpo e regra de extrato no doc 07

### Correções

- documents: tabela do PDF não deixa título nem totais sozinhos na outra página
- documents: relatórios e PDFs baixam no app instalado (PWA)

## 2026.12.7-5 (2026-12-07)

Desde v2026.12.7-4.

### Documentação

- audit: o que entra e o que saiu da Auditoria

### Reorganização

- audit: Auditoria só com o essencial, sem registros de rotina e do dia a dia

### Correções

- billing: cobrança avulsa substituída sai da lista sem ser apagada

### Novo

- audit: espaço novo, configuração inicial, horário do WhatsApp e estorno parcial na Auditoria
- admin: piloto de novidade também na Auditoria do espaço

## 2026.12.7-4 (2026-12-07)

Desde v2026.12.7-3.

### Correções

- audit: frase do saque com chave aleatória sem palavra repetida

## 2026.12.7-3 (2026-12-07)

Desde v2026.12.7-2.

### Documentação

- billing: estorno feito por fora de cobrança paga online fica para depois
- audit: revisão completa da Auditoria e o que ficou de fora

### Novo

- billing: código do comprovante no pagamento manual
- platform: aviso claro nas telas quando um botão de emergência pausa algo
- online-payments: saques no histórico e no extrato
- online-payments: código de confirmação antes do saque e do estorno
- audit: saque, estorno e conta de recebimento na Auditoria
- audit: usuários, convites, senha e verificação em duas etapas no servidor
- audit: pagamento online, plano e mensagens automáticas na Auditoria
- audit: autorização do menor e inscrições de evento na Auditoria
- events: código do comprovante no pagamento pelo leitor de ingressos

### Correções

- billing: Atualizar de Cobranças também relê o pagamento online
- admin: pedido LGPD com espaço e reinício da verificação em duas etapas sempre registrado

## 2026.12.7-2 (2026-12-07)

Desde v2026.12.7.

### Novo

- admin: configurações da plataforma com botões de emergência e liberação por espaço
- online-payments: webhook de validação de saque do Asaas

### Documentação

- online-payments: respostas do gerente de contas do Asaas sobre taxa e BaaS

## 2026.12.7 (2026-12-07)

Desde v2026.12.4-2.

### Correções

- communication: número conectado do WhatsApp no formato do país
- online-payments: trava no servidor contra segunda subconta do espaço

## 2026.12.4-2 (2026-12-04)

Desde v2026.12.4.

### Correções

- whatsapp: aviso da Meta antes do registro tenta de novo em vez de se perder
- communication: lembrete de cobrança sempre pelo modelo da Meta, com a página da cobrança
- seo: telas de entrada fora do robots.txt para o Google ler o noindex

### Testes

- landing: cards de área agora são links para /para/*

## 2026.12.4 (2026-12-04)

Desde v2026.11.29.

### Documentação

- online-payments: plano da conta de recebimento 100% no GestaraHub (BaaS)
- pendencias: testes de banco enviam e-mail de verdade pelo SES
- product: reposição de aula fora do escopo na área do aluno (doc 23)

### Correções

- online-payments: tabela de taxas e cobrança online mais legíveis
- landing: site e páginas por nicho só prometem o que o produto faz

### Novo

- online-payments: homologação BaaS do Asaas com selo, suporte e cláusula modelo
- seo: robots, sitemap, JSON-LD e páginas dedicadas por nicho (/para/*)

## 2026.11.29 (2026-11-29)

Desde v2026.11.27-3.

### Correções

- forms: erro abaixo do campo, em vermelho e com foco, nos formulários fora do padrão
- admin: erro do servidor abaixo do campo, com foco, em todos os formulários do painel

### Testes

- e2e: botões sempre ativos, erro conferido abaixo do campo

### Novo

- subscription: Pix pendente do checkout volta ao reabrir, sem caixas aninhadas e com o nome do cartão em linha própria
- subscription: validade do cartão conferida (mês, vencido) no checkout

## 2026.11.27-3 (2026-11-27)

Desde v2026.11.27-2.

### Novo

- ui: sinal de carregamento ao abrir outra tela e ao reler dados guardados

### Correções

- classes: gaveta de cancelar matrícula com o nome do aluno só no cabeçalho

## 2026.11.27-2 (2026-11-27)

Desde v2026.11.27.

### Novo

- admin: chave da conta de recebimento sem valer em Saúde e no espaço
- online-payments: aviso de recebimento parado e cadastro da chave nova pelo espaço
- online-payments: chave da subconta em uso semanal e avisos ACCESS_TOKEN_* do Asaas

## 2026.11.27 (2026-11-27)

Desde v2026.11.26.

### Novo

- classes: cancelar matrícula pergunta o plano, as cobranças e o estorno; cobrança da turma trava só com aluno ativo
- ui: gravação só termina com a tela atualizada e barra fina enquanto salva

### Testes

- e2e: linha paga com recibo, estorno e desfazer no menu ⋮

### Correções

- two-factor: prazo da prova do segundo fator no relógio do banco
- auth: sair encerra só a sessão deste aparelho

### Documentação

- business-model: taxa em percentual sem aviso a espaços antigos

## 2026.11.26 (2026-11-26)

Desde v2026.11.25-9.

### Documentação

- pendencias: aviso da taxa nova, estorno fase 2 e telas em tempo real

### Novo

- online-payments: histórico com aluno, busca, ações, estornos e versão de celular
- billing: estornar pagamento pelo app, botão Atualizar em Cobranças e selo do código gerado
- plans: taxa do GestaraHub em percentual com mínimo e teto, contrato e telas

### Correções

- preferences: conta nova no mesmo navegador não herda as preferências da anterior
- dev: túnel do webhook também com o dev em https

## 2026.11.25-9 (2026-11-25)

Desde v2026.11.25-8.

### Novo

- pwa: logo pulsando na abertura no lugar da barrinha
- pwa: app instalado reabre na última tela vista da conta

### Correções

- audio: som da chamada e do sino no app instalado do iPhone depois de voltar ao app

## 2026.11.25-8 (2026-11-25)

Desde v2026.11.25-7.

### Correções

- pwa: barrinha da abertura animada e sem a barra fina do topo por cima

## 2026.11.25-7 (2026-11-25)

Desde v2026.11.25-6.

### Documentação

- pendencias: saque sem o código do Asaas para depois

### Novo

- online-payments: saque à espera do código do Asaas avisa, mostra o valor reservado e leva à conta
- pwa: abertura cobre a primeira tela até as leituras terminarem
- releases: novidades agrupadas por dia

### Correções

- auth: proxy renova a sessão do banco e sessão vencida leva ao login com aviso
- ui: botão do rodapé que não cabe desce para uma linha inteira no celular e saque com Transferir

## 2026.11.25-6 (2026-11-25)

Desde v2026.11.25-5.

### Novo

- classes: cobrança travada na 1ª matrícula, inativar bloqueado com alunos ativos e duplicar turma
- online-payments: tela espera a situação do Asaas, tour na conta e Já criei a senha
- preferences: boas-vindas, tours e dicas vistos ficam na conta, valem em qualquer aparelho

### Correções

- online-payments: Cobrar online mostra o código gerado na hora, com o aviso junto
- online-payments: webhook das subcontas sem os avisos de Pix Automático, lista essencial se o Asaas recusar e nova tentativa só depois de 6 horas
- onboarding: Entendi visível na faixa Comece por aqui no tema escuro

## 2026.11.25-5 (2026-11-25)

Desde v2026.11.25-4.

### Correções

- admin: selo Aviso em âmbar na tela de erros
- online-payments: chave Pix só com a conta aprovada no Asaas e aviso claro antes disso
- tour: tour só começa sem janela aberta, depois de Conta criada e do pedido de proteger o acesso
- online-payments: ativar sem o aceite leva o foco e a rolagem até a caixa dos termos

### Documentação

- online-payments: análise da conta no Asaas e avisos marcados para depois

### Novo

- online-payments: situação real da conta no Asaas, cartão Deixe sua conta pronta e avisos das subcontas

## 2026.11.25-4 (2026-11-25)

Desde v2026.11.25-3.

### Documentação

- pwa: abertura, aviso de versão e recursos do app instalado para depois

### Novo

- pwa: aviso de nova versão ao voltar para o app
- pwa: tela de abertura do app instalado com a logo enquanto o painel carrega

## 2026.11.25-3 (2026-11-25)

Desde v2026.11.25-2.

### Novo

- log: erros do navegador também nas telas sem login, com limite por IP

### Correções

- admin: leitura das notas fiscais do plano pelo painel (migração 109), a aba Assinatura do espaço quebrava
- log: toda ação do servidor registra o erro com o espaço e o usuário
- log: alerta de erro novo sai mesmo quando a ação já respondeu
- online-payments: abertura da subconta espera até 2 minutos e conta aberta sem chave avisa a equipe

### Documentação

- online-payments: passos de acesso ao Asaas com o e-mail de boas-vindas e o prazo do link

## 2026.11.25-2 (2026-11-25)

Desde v2026.11.25.

### Documentação

- pendencias: telas para conferir depois dos ajustes de 25/11

### Novo

- communication: mensagens em lista como Relatórios e prazo e horário só com o WhatsApp oficial
- core: celular sem o 9 recusado nos formulários
- layout: termos de uso e privacidade no menu da conta

### Correções

- settings: configurações em largura inteira, nome e área lado a lado e fuso com nomes curtos
- forms: endereço pela largura do bloco, CEP com traço e celular sem aperto ao ativar recebimentos

## 2026.11.25 (2026-11-25)

Desde v2026.11.24.

### Documentação

- subscription: respostas da contabilidade, e-mail da nota e trabalho à mão no Asaas

### Novo

- subscription: cancelamento com devolução pelo suporte e texto claro no Voltar ao Grátis
- subscription: e-mail da nota emitida, uma nota por pagamento e conferência diária
- support: pedido direto para a equipe, sem o assistente

## 2026.11.24 (2026-11-24)

Desde v2026.11.22.

### Novo

- legal: versão 1.3 dos termos e da privacidade para a revisão da Meta

## 2026.11.22 (2026-11-22)

Desde v2026.11.19.

### Correções

- whatsapp: variáveis de texto da biblioteca da Meta com até 30 caracteres

### Novo

- subscription: nota fiscal (NFS-e) do plano pelo Asaas
- db: tabela platform_invoices para as notas fiscais do plano
- subscription: estorno do plano volta ao Grátis e fatura discreta até 5 dias antes

### Outros

- usar o Chrome do runner no e2e e tentar de novo o download

## 2026.11.19 (2026-11-19)

Desde v2026.11.18.

### Correções

- online-payments: recadastrar o webhook das subcontas quando o token muda
- communication: telefone com DDI fora das faixas conhecidas e modelos ao atualizar em segundo plano
- settings: fuso do espaço novo pelo aparelho de quem cria a conta
- online-payments: saque via Pix sem repetir
- subscription: checkout do plano sem assinatura órfã e com e-mails próprios
- communication: status do WhatsApp só avança e leitura marca as anteriores

### Novo

- subscription: Pix Automático na assinatura do plano
- communication: avisos automáticos esperam a aprovação dos modelos na Meta
- online-payments: passos de acesso ao Asaas depois de ativar

### Outros

- reservar as portas do Supabase local fora da faixa de conexões de saída

### Documentação

- lgpd: permissão do Asaas para encerrar subcontas

### Desempenho

- chamadas externas em segundo plano, com tempo limite e novas tentativas

## 2026.11.18 (2026-11-18)

Desde v2026.11.16-2.

### Documentação

- whatsapp: situação na Meta, modelos mestres e reconexão
- email: retorno de bounce e reclamação do SES
- whatsapp: passo a passo da Meta e decisão do cadastro incorporado
- whatsapp: credenciais, envio por modelo e avisos por espaço
- invoice phase 1 spec, subaccount closing and account deletion plan

### Correções

- communication: selecionar todos espera a lista de alunos carregar
- communication: teste de envio no padrão dos formulários, sem número real
- whatsapp: reconectar número já ativo sem registrar o PIN de novo
- whatsapp: texto maior no lembrete de evento para a Meta aceitar
- whatsapp: conexão pela Meta salva o número e envia os modelos em segundo plano
- reminders: painel de Lembretes fecha ao abrir um link
- layout: fundo não rola com o menu aberto no celular
- layout: cartão do plano fecha o menu no celular
- whatsapp: abrir o WhatsApp na mesma janela no app instalado
- e2e: sessão vencida sem 500 na leitura da conta de pagamento e menu da linha à espera do Acompanhamento
- e2e: corrigir condições de corrida no smoke de cobrança online e graduação

### Novo

- whatsapp: modelos mestres, com a cobrança pela biblioteca da Meta
- whatsapp: situação do número na Meta dentro do sistema
- whatsapp: sem franquia de mensagens; o espaço paga a Meta direto, explícito no app
- plans: Expansão fora do checkout e da troca de plano
- layout: arrastar da borda esquerda abre o menu no celular
- plans: Expansão fora da vitrine e frase da taxa mais simples
- subscription: endereço de cobrança obrigatório no checkout do plano
- communication: WhatsApp oficial pelo número de cada espaço
- contracts: conexão do WhatsApp por espaço e campos do modelo da Meta
- db: guardar modelo da Meta nos registros e nos modelos de mensagem
- db: credenciais do WhatsApp de cada espaço no Vault
- releases: adicionar badge de versão nos cabeçalhos de novidades
- admin: exibir versão da aplicação no rodapé da barra lateral

### Manutenção

- supabase: login local também em https
- release: 2026.11.17

### Desempenho

- world: silenciar aviso de tempo de ações lentas por padrão

## 2026.11.16-2 (2026-11-16)

Desde v2026.11.16.

### Documentação

- release: mapear fluxo de PR, changelog e tags

### Correções

- auth: ler claims de access_token sem acessar session.user
- world: usar PT409 em conflitos otimistas para evitar loop no PostgREST
- settings: prevent mobile horizontal overflow in business hours dialog
- help: replace Date.now timers in on-screen guide

### Novo

- ui: barra global de carregamento nas rotas e esqueletos iniciais
- ui: barra e bloqueio visual ao salvar modais e drawers

### Testes

- e2e: align menu, communication, webhook and guide specs

## 2026.11.16 (2026-11-16)

- Primeira versão marcada.
