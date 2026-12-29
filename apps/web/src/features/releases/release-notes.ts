/**
 * Novidades do GestaraHub para quem usa (doc technical/27). Uma entrada por
 * versao, a mais nova primeiro. Texto curto, sem termo tecnico, 3 a 6 itens.
 * O agente redige a partir das mudancas da versao e o dono aprova antes do
 * deploy; `pnpm release:prepare` avisa se a versao nova ainda nao tem entrada.
 */
export interface ReleaseNoteItem {
  text: string;
}

export interface ReleaseNote {
  /** Mesma versao do `package.json` (ex.: "2026.11.10"). */
  version: string;
  /** Dia da versao, "yyyy-MM-dd". */
  date: string;
  items: ReleaseNoteItem[];
}

export const RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    version: "2026.12.29",
    date: "2026-12-29",
    items: [
      { text: "Pesquisa de satisfação: a nota do seu espaço e o que melhorar (Pro)." },
      { text: "Chame de volta quem saiu há pouco tempo (Pro)." },
    ],
  },
  {
    version: "2026.12.26",
    date: "2026-12-26",
    items: [
      { text: "Link de cadastro: o aluno ou o responsável preenche os próprios dados." },
      { text: "Sentimos sua falta e pacote acabando saem sozinhos no Pro." },
      { text: "Evento amanhã automático, para ligar em Mensagens." },
      { text: "Cartão no Início com o que o Pro fez no mês." },
      { text: "Filtro Em risco mostra quem está sumindo ou parou de pagar." },
    ],
  },
  {
    version: "2026.12.23-4",
    date: "2026-12-23",
    items: [
      { text: "Relatórios com cabeçalho mais limpo e o nome do espaço em destaque." },
      { text: "Tabelas longas repetem os títulos das colunas em cada página." },
      { text: "Lista de presença sem marcações sai em branco, pronta para marcar à mão." },
    ],
  },
  {
    version: "2026.12.23",
    date: "2026-12-23",
    items: [{ text: "Relatórios em PDF com a logo nova do GestaraHub." }],
  },
  {
    version: "2026.12.21-3",
    date: "2026-12-21",
    items: [
      { text: "Link de autorização do responsável mais seguro, válido por 30 dias." },
      { text: "Avisos do topo alinhados ao conteúdo da página." },
    ],
  },
  {
    version: "2026.12.21-2",
    date: "2026-12-21",
    items: [{ text: "Confirmação de segurança do cadastro alinhada ao formulário." }],
  },
  {
    version: "2026.12.21",
    date: "2026-12-21",
    items: [
      { text: "Mude o horário ou o professor só daquela aula." },
      { text: "Lembrete de feriado com aula marcada, também estadual." },
      { text: "Atalhos no ícone do app e aviso quando cai a internet." },
      { text: "Avisos de dados da conta de recebimento a confirmar." },
      { text: "Mais proteção no cadastro e no envio de arquivos." },
    ],
  },
  {
    version: "2026.12.18",
    date: "2026-12-18",
    items: [{ text: "Avisos do plano chegam só pelo GestaraHub, sem e-mail repetido." }],
  },
  {
    version: "2026.12.16-2",
    date: "2026-12-16",
    items: [
      { text: "Aviso no sino e por e-mail quando um saque não sai." },
      { text: "Aviso quando um estorno é negado, e dá para pedir de novo." },
      { text: "Link para os detalhes do plano na janela de pagamento." },
    ],
  },
  {
    version: "2026.12.16",
    date: "2026-12-16",
    items: [
      { text: "Pague a mensalidade do plano por Pix sem sair da tela." },
      { text: "Aviso no topo 3 dias antes de o plano renovar." },
      { text: "Corrigido: a fatura do plano mostra a mensalidade que vence primeiro." },
    ],
  },
  {
    version: "2026.12.15-8",
    date: "2026-12-15",
    items: [{ text: "Melhorias internas de estabilidade." }],
  },
  {
    version: "2026.12.15-7",
    date: "2026-12-15",
    items: [{ text: "Melhorias internas de estabilidade." }],
  },
  {
    version: "2026.12.15-6",
    date: "2026-12-15",
    items: [{ text: "Melhorias internas de estabilidade." }],
  },
  {
    version: "2026.12.15-5",
    date: "2026-12-15",
    items: [
      { text: "Ajuda e Fale com a gente agora são itens separados no menu." },
      { text: "E-mail de resposta da equipe abre direto a conversa." },
    ],
  },
  {
    version: "2026.12.15-4",
    date: "2026-12-15",
    items: [
      { text: "Baixar os dados do espaço agora pede um código." },
      { text: "Remover meu acesso agora fica em Segurança." },
      { text: "Corrigido: baixar os dados e desfazer a exclusão do espaço." },
    ],
  },
  {
    version: "2026.12.15-3",
    date: "2026-12-15",
    items: [{ text: "Nossa equipe agora pode falar com você pelo Fale com a gente, com aviso por e-mail." }],
  },
  {
    version: "2026.12.15-2",
    date: "2026-12-15",
    items: [{ text: "Melhorias internas de estabilidade." }],
  },
  {
    version: "2026.12.15",
    date: "2026-12-15",
    items: [
      { text: "Trocar o e-mail de um usuário em Usuários." },
      { text: "Login com ajuda para quem perdeu o e-mail." },
      { text: "Sair de um espaço pelo menu da conta." },
      { text: "Zona de perigo: encerrar a conta de recebimento." },
      { text: "Excluir o espaço com 30 dias para desfazer." },
    ],
  },
  {
    version: "2026.12.10",
    date: "2026-12-10",
    items: [
      { text: "Dias sem aula: cancele aula, pause turma ou marque feriado." },
      { text: "Cancelar turma encerra as matrículas numa ação só." },
      { text: "Lembretes do WhatsApp com botões Ver cobrança e Ver pagamento." },
      { text: "Mensagem sai mesmo com modelo em análise, se o aluno escreveu nas últimas 24 horas." },
      { text: "Histórico de mensagens agrupado e motivos de falha mais claros." },
      { text: "Relatórios e PDFs baixam no app instalado." },
    ],
  },
  {
    version: "2026.12.7-5",
    date: "2026-12-07",
    items: [
      { text: "Auditoria mais enxuta: dinheiro, acessos e dados pessoais." },
      { text: "Edição do aluno mostra na Auditoria o que mudou." },
    ],
  },
  {
    version: "2026.12.7-4",
    date: "2026-12-07",
    items: [{ text: "Texto do saque na Auditoria corrigido." }],
  },
  {
    version: "2026.12.7-3",
    date: "2026-12-07",
    items: [
      { text: "Saque e estorno pedem um código de confirmação." },
      { text: "Saques aparecem no histórico, com quem pediu." },
      { text: "Extrato em PDF traz os saques e o resumo do mês." },
      { text: "Atualizar em Cobranças traz também os avisos de pagamento." },
      { text: "Avisos claros quando algo está pausado por pouco tempo." },
      { text: "Código do comprovante da maquininha no pagamento registrado." },
      { text: "Auditoria registra saques, estornos, acessos e mensagens automáticas." },
    ],
  },
  {
    version: "2026.12.7-2",
    date: "2026-12-07",
    items: [{ text: "Saques e estornos com uma conferência a mais de segurança." }],
  },
  {
    version: "2026.12.7",
    date: "2026-12-07",
    items: [
      { text: "Ativar recebimentos com clique duplo não abre conta repetida." },
      { text: "Número do WhatsApp conectado aparece no formato certo." },
    ],
  },
  {
    version: "2026.12.4-2",
    date: "2026-12-04",
    items: [
      { text: "Lembrete de cobrança no WhatsApp sempre com o botão Pagar." },
      { text: "Página da cobrança mostra valor e contato do espaço." },
      { text: "Situação das mensagens do WhatsApp mais confiável." },
    ],
  },
  {
    version: "2026.12.4",
    date: "2026-12-04",
    items: [
      { text: "Selo e suporte do Asaas nas telas de pagamento." },
      { text: "Termos atualizados sobre a conta de recebimento." },
      { text: "Tabela de taxas com débito e boleto, mais clara." },
      { text: "Páginas para cada área: lutas, pilates, dança e mais." },
      { text: "Site revisado: só promete o que o sistema faz." },
    ],
  },
  {
    version: "2026.11.29",
    date: "2026-11-29",
    items: [
      { text: "Pix do plano volta na tela se você sair antes de pagar." },
      { text: "Cartão: nome em linha própria e validade conferida." },
      { text: "Erros aparecem abaixo do campo, com o cursor nele." },
      { text: "Botões de salvar sempre ativos, dizendo o que falta." },
    ],
  },
  {
    version: "2026.11.27-3",
    date: "2026-11-27",
    items: [
      { text: "Barra de carregamento ao abrir turmas, alunos e eventos." },
      { text: "Telas não mostram mais vazio antes de carregar." },
      { text: "Abra turmas, alunos e eventos em nova aba com Ctrl+clique." },
      { text: "Cancelar matrícula com texto mais curto." },
    ],
  },
  {
    version: "2026.11.27-2",
    date: "2026-11-27",
    items: [
      { text: "Aviso quando o recebimento online parar." },
      { text: "Cadastre uma chave nova do Asaas em Recebimentos online." },
    ],
  },
  {
    version: "2026.11.27",
    date: "2026-11-27",
    items: [
      { text: "Cancelar matrícula pergunta o que fazer com plano e cobranças." },
      { text: "Estorne o que já foi pago ao cancelar a matrícula." },
      { text: "Turma sem alunos ativos volta a mudar a cobrança." },
      { text: "Salvar espera a tela atualizar, com barra de carregamento." },
      { text: "Sair em um aparelho não desconecta mais os outros." },
    ],
  },
  {
    version: "2026.11.26",
    date: "2026-11-26",
    items: [
      { text: "Estorne pagamentos pelo app e escolha reabrir ou encerrar a cobrança." },
      { text: "Recebimentos online mostra o aluno, tem busca e ações em cada linha." },
      { text: "Cobranças mostram quando o Pix ou o link já foi gerado." },
      { text: "Botão Atualizar na tela de Cobranças." },
      { text: "Taxa do GestaraHub em percentual: 1,5% no Grátis e 1% nos planos pagos." },
    ],
  },
  {
    version: "2026.11.25-9",
    date: "2026-11-25",
    items: [
      { text: "App instalado reabre na última tela que você viu." },
      { text: "Logo pulsando enquanto o app abre." },
      { text: "Som da chamada e do sino volta no app instalado do iPhone." },
    ],
  },
  {
    version: "2026.11.25-8",
    date: "2026-11-25",
    items: [{ text: "Abertura do app com a barrinha animada e sem barra no topo." }],
  },
  {
    version: "2026.11.25-7",
    date: "2026-11-25",
    items: [
      { text: "Saque avisa quando falta confirmar no Asaas." },
      { text: "Valor reservado para saque aparece no saldo." },
      { text: "Botão para abrir sua conta no Asaas e confirmar." },
      { text: "Sessão vencida leva ao login, sem tela vazia." },
      { text: "App instalado abre com a primeira tela pronta." },
      { text: "Novidades agrupadas por dia." },
    ],
  },
  {
    version: "2026.11.25-6",
    date: "2026-11-25",
    items: [
      { text: "Boas-vindas e tours não voltam em outro aparelho." },
      { text: "Recebimentos online abre com a situação do Asaas já carregada." },
      { text: "Botão Já criei a senha na conta de recebimento." },
      { text: "Cobrança da turma travada depois da primeira matrícula." },
      { text: "Duplicar turma para criar outra com os mesmos dados." },
      { text: "Turma com alunos ativos não pode ser inativada." },
    ],
  },
  {
    version: "2026.11.25-5",
    date: "2026-11-25",
    items: [
      { text: "Situação da sua conta de recebimento no Asaas, com o que falta." },
      { text: "Botões para criar a senha e enviar os documentos no Asaas." },
      { text: "Aviso por e-mail quando o Asaas aprovar a conta." },
      { text: "Pix com aviso claro enquanto o Asaas analisa a conta." },
      { text: "Estornos e contestações de alunos avisados no app." },
    ],
  },
  {
    version: "2026.11.25-4",
    date: "2026-11-25",
    items: [
      { text: "App instalado abre com a logo enquanto o Painel carrega." },
      { text: "Aviso de nova versão ao voltar para o app, com botão Atualizar." },
    ],
  },
  {
    version: "2026.11.25-3",
    date: "2026-11-25",
    items: [
      { text: "Ativar recebimentos espera o Asaas abrir a conta, até 2 minutos." },
      { text: "Passos de acesso ao Asaas citam o e-mail e o prazo do link." },
    ],
  },
  {
    version: "2026.11.25-2",
    date: "2026-11-25",
    items: [
      { text: "Termos de uso e privacidade no menu da sua conta." },
      { text: "Mensagens da Comunicação em lista, com ícone para cada aviso." },
      { text: "Prazo e horário dos avisos só com o WhatsApp oficial." },
      { text: "Configurações mais organizadas, com fuso horário mais claro." },
      { text: "Celular sem o 9 é recusado no cadastro." },
    ],
  },
  {
    version: "2026.11.25",
    date: "2026-11-25",
    items: [
      { text: "Nota fiscal do plano chega por e-mail, com o PDF." },
      { text: "Cancelamento com devolução em até 7 dias, pelo suporte." },
      { text: "Voltar ao Grátis explica que o período pago continua." },
    ],
  },
  {
    version: "2026.11.24",
    date: "2026-11-24",
    items: [
      { text: "Termos de uso e privacidade atualizados, versão 1.3." },
      { text: "Privacidade explica os dados do WhatsApp e como apagá-los." },
      { text: "Termos com o custo das mensagens e o estorno do plano." },
    ],
  },
  {
    version: "2026.11.22",
    date: "2026-11-22",
    items: [
      { text: "Nota fiscal de cada pagamento do plano, em Configurações > Plano." },
      { text: "Aviso da próxima fatura do plano só perto do vencimento." },
      { text: "Avisos de cobrança no WhatsApp aceitos com nomes longos." },
    ],
  },
  {
    version: "2026.11.19",
    date: "2026-11-19",
    items: [
      { text: "Plano no Pix com débito automático e e-mails do plano com a cara do GestaraHub." },
      { text: "Passo a passo para entrar na sua conta de recebimento no Asaas." },
      { text: "Saque via Pix protegido contra pedido em dobro." },
      { text: "Telas mais rápidas: avisos e limpezas rodam em segundo plano." },
      { text: "Lembretes do WhatsApp esperam a aprovação e tentam de novo se a Meta falhar." },
      { text: "Espaço novo já vem no fuso horário de onde você está." },
    ],
  },
  {
    version: "2026.11.18",
    date: "2026-11-18",
    items: [
      { text: "WhatsApp automático pelo número do seu espaço, no Profissional." },
      { text: "Situação do seu WhatsApp na Meta, com aviso de pagamento." },
      { text: "Lembretes de cobrança com botão Pagar agora no WhatsApp." },
      { text: "Endereço de cobrança no checkout do plano." },
      { text: "No celular, arrastar da borda esquerda abre o menu." },
      { text: "Novidades mostram o número de cada versão." },
    ],
  },
  {
    version: "2026.11.16-2",
    date: "2026-11-16",
    items: [
      { text: "Barra no topo mostra quando uma tela ou painel está carregando." },
      { text: "Formulários indicam o salvamento e evitam fechar por engano no meio." },
      { text: "Horários cabem melhor no celular e salvamentos simultâneos estão mais estáveis." },
    ],
  },
  {
    version: "2026.11.16",
    date: "2026-11-16",
    items: [
      { text: "Inscrição pública em eventos por link, com ingresso e QR code." },
      { text: "Evento de graduação, graduação em grupo e mudança de turma." },
      { text: "Chamada com botão Salvar e rascunho guardado no aparelho." },
      { text: "Selo Em atraso e filtro Visitante na lista de alunos." },
      { text: "Cores das modalidades no calendário e tela própria de Certificados." },
      { text: "Resumo financeiro mais claro, com filtro direto pelos cards." },
    ],
  },
  {
    version: "2026.11.10",
    date: "2026-11-10",
    items: [
      { text: "Eventos e seminários com inscrição, chamada e certificado." },
      { text: "Mais de um instrutor por evento, escolhido por dia." },
      { text: "Escolha o som da chamada em Preferências." },
      { text: "Menu ⋮ das listas mais curto, com Acompanhamento." },
      { text: "Formulários de turma e evento organizados em partes." },
      { text: "Ao salvar, o cursor vai para o campo que falta." },
    ],
  },
];

/** Versao mais nova com novidades (o ponto no menu compara com esta). */
export const LATEST_RELEASE_VERSION: string | undefined = RELEASE_NOTES[0]?.version;

/** Um dia na tela de Novidades: todas as versoes do dia juntas. */
export interface ReleaseDay {
  date: string;
  /** Versao mais nova do dia (o selo do dia). */
  latestVersion: string;
  items: ReleaseNoteItem[];
}

/**
 * Agrupa as versoes por dia (25/11/2026: sete versoes no mesmo dia repetiam a
 * data sete vezes). Mantem a ordem, da mais nova para a mais antiga, e tira o
 * item repetido entre versoes do mesmo dia.
 */
export function releaseNotesByDay(notes: readonly ReleaseNote[] = RELEASE_NOTES): ReleaseDay[] {
  const days: ReleaseDay[] = [];
  for (const note of notes) {
    let day = days.find((d) => d.date === note.date);
    if (!day) {
      day = { date: note.date, latestVersion: note.version, items: [] };
      days.push(day);
    }
    for (const item of note.items) {
      if (!day.items.some((existing) => existing.text === item.text)) day.items.push(item);
    }
  }
  return days;
}
