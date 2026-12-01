import type { ClassesBusinessSegment } from "@gestarahub/contracts";
import type { LandingFaqItem } from "./landing-faqs";

export type SeoSegmentId = Exclude<ClassesBusinessSegment, "custom">;

export interface SegmentHighlight {
  title: string;
  description: string;
}

export interface SegmentLandingPage {
  slug: string;
  segmentId: SeoSegmentId;
  shortLabel: string;
  seoTitle: string;
  metaDescription: string;
  keywords: readonly string[];
  badge: string;
  headline: string;
  subtitle: string;
  pains: readonly SegmentHighlight[];
  highlights: readonly SegmentHighlight[];
  faqs: readonly LandingFaqItem[];
}

export const SEGMENT_LANDING_PAGES: readonly SegmentLandingPage[] = [
  {
    slug: "academias-de-luta",
    segmentId: "martial_arts",
    shortLabel: "Academias de luta",
    seoTitle: "Sistema para Academia de Lutas, Jiu-Jitsu e Artes Marciais",
    metaDescription:
      "Sistema de gestão de turmas para academias de luta, jiu-jitsu, judô e muay thai. Chamada no celular, controle de faixas e graduação, mensalidades e Pix automático. Plano grátis.",
    keywords: [
      "sistema para academia de lutas",
      "sistema para academia de jiu-jitsu",
      "controle de alunos e mensalidades jiu-jitsu",
      "controle de faixas e graduação",
      "sistema de gestão de turmas de artes marciais",
    ],
    badge: "Lutas e artes marciais",
    headline: "Sistema de gestão para academias de luta e artes marciais",
    subtitle:
      "Organize turmas de jiu-jitsu, muay thai, judô, boxe e karatê. Faça chamada no celular, acompanhe aulas para troca de faixa e receba mensalidades com Pix automático.",
    pains: [
      {
        title: "Contar aulas no caderno para graduação",
        description:
          "O GestaraHub conta automaticamente a frequência em cada faixa e avisa quais alunos já cumpriram os requisitos para graduar.",
      },
      {
        title: "Cobrar mensalidade atrasada no WhatsApp",
        description:
          "Gere mensalidades em segundos, envie o link de Pix ou cartão e deixe a baixa automática avisar quando o aluno pagar.",
      },
      {
        title: "Aula experimental perdida no meio do tatame",
        description:
          "Registre alunos experimentais e avulsos direto na chamada do celular, sem precisar interromper o treino.",
      },
    ],
    highlights: [
      {
        title: "Trilhas de faixas e graduação prontas",
        description:
          "Modelos configurados para Jiu-Jitsu (adulto e infantil), Judô, Muay Thai, Karatê, Taekwondo e Capoeira, com histórico completo de graduações.",
      },
      {
        title: "Chamada rápida no celular do instrutor",
        description:
          "Cada instrutor acessa só suas turmas, marca presença com um toque e não vê os dados financeiros da academia.",
      },
      {
        title: "Mensalidades, planos e Pix automático",
        description:
          "Controle planos mensais, trimestrais ou aulas avulsas com emissão de cobrança online e baixa automática na hora do pagamento.",
      },
      {
        title: "Repasse de instrutores sem planilha",
        description:
          "Configure repasse fixo, por aula dada, por aluno ativo ou percentual do recebido e feche o mês com um clique.",
      },
    ],
    faqs: [
      {
        question: "O sistema controla faixas, graus e troca de faixa no jiu-jitsu?",
        answer:
          "Sim. O GestaraHub já vem com trilhas de faixas para jiu-jitsu, judô, muay thai e outras lutas, conta as presenças automaticamente e indica quem está apto para graduar.",
      },
      {
        question: "Os instrutores conseguem fazer chamada pelo celular sem ver o financeiro?",
        answer:
          "Sim. Você cria um acesso próprio para cada instrutor: ele vê apenas as turmas dele e faz a chamada pelo celular, sem acesso ao caixa ou mensalidades.",
      },
      {
        question: "Tem limite de alunos ou turmas no plano grátis?",
        answer:
          "Não. O plano grátis não tem limite de alunos nem de turmas e não exige cartão de crédito.",
      },
    ],
  },
  {
    slug: "studios-de-pilates",
    segmentId: "pilates_yoga",
    shortLabel: "Studios de pilates e yoga",
    seoTitle: "Sistema de Gestão para Studio de Pilates e Yoga",
    metaDescription:
      "Sistema de gestão de turmas e horários para studios de pilates e yoga. Controle vagas por aparelho, reposições, pacotes de aulas, chamada no celular e mensalidades com Pix.",
    keywords: [
      "sistema para studio de pilates",
      "sistema de gestão para pilates",
      "controle de alunos e mensalidades pilates",
      "agenda de turmas de pilates",
      "sistema para estúdio de yoga",
    ],
    badge: "Pilates e yoga",
    headline: "Sistema de gestão para studios de pilates e yoga",
    subtitle:
      "Controle vagas por horário e aparelho, reposições, evolução física dos alunos e mensalidades ou pacotes de aulas — tudo no celular e sem planilhas.",
    pains: [
      {
        title: "Turma lotada por erro de agendamento",
        description:
          "Defina o limite exato de vagas de cada horário (solo, reformer ou individual) e veja em segundos onde ainda há espaço.",
      },
      {
        title: "Perder o controle de pacotes e reposições",
        description:
          "Trabalhe com mensalidade recorrente ou pacote de aulas: a cada presença marcada, o saldo do aluno atualiza sozinho.",
      },
      {
        title: "Anotar evolução e dor em fichas de papel",
        description:
          "Registre medidas de flexibilidade, dor (0 a 10) e observações de aula na ficha do aluno com histórico organizado.",
      },
    ],
    highlights: [
      {
        title: "Grade com limite de vagas por horário",
        description:
          "Organize turmas reduzidas de 3 a 6 alunos ou aulas individuais (1 a 1) com lista de espera quando o horário lota.",
      },
      {
        title: "Mensalidades ou pacotes de aulas",
        description:
          "Venda planos mensais ou pacotes fechados (ex.: 8 ou 12 aulas) com desconto automático na chamada e cobrança via Pix.",
      },
      {
        title: "Acompanhamento de evolução do aluno",
        description:
          "Acompanhe flexibilidade, escala de dor, postura e anotações de cada sessão em uma linha do tempo limpa.",
      },
      {
        title: "Fechamento de repasse dos instrutores",
        description:
          "Calcule automaticamente quanto cada instrutor recebe por aula dada, por aluno atendido ou percentual sobre as mensalidades.",
      },
    ],
    faqs: [
      {
        question: "Funciona para turmas pequenas de pilates em aparelho e aulas individuais?",
        answer:
          "Sim. Você define a capacidade exata de cada horário — 1 vaga para aula particular ou 3, 4 ou 6 vagas para turmas em aparelho.",
      },
      {
        question: "Posso controlar alunos que pagam por pacote de aulas?",
        answer:
          "Sim. No modo pacote de aulas, cada presença marcada na chamada desconta automaticamente do saldo contratado pelo aluno.",
      },
      {
        question: "Consigo registrar avaliações físicas e observações de dor?",
        answer:
          "Sim. A ficha do aluno permite registrar medidas como flexibilidade e escala de dor, além de observações de evolução ao longo do tempo.",
      },
    ],
  },
  {
    slug: "treinamento-funcional",
    segmentId: "functional_training",
    shortLabel: "Funcional e crossfit",
    seoTitle: "Sistema para Treinamento Funcional, CrossFit e Calistenia",
    metaDescription:
      "Sistema de gestão de turmas para boxes de treinamento funcional, crossfit, HIIT e calistenia. Controle de alunos, vagas por horário, chamada no celular e mensalidades com Pix.",
    keywords: [
      "sistema para treinamento funcional",
      "sistema para box de crossfit",
      "gestão de turmas de funcional",
      "controle de mensalidades academia funcional",
    ],
    badge: "Funcional e crossfit",
    headline: "Sistema de gestão para treinamento funcional, crossfit e calistenia",
    subtitle:
      "Organize turmas por horário, controle vagas, acompanhe a evolução física dos alunos e automatize a cobrança de mensalidades via Pix sem pagar mensalidade cara.",
    pains: [
      {
        title: "Descontrole de quem está ativo ou inadimplente",
        description:
          "Saiba em um olhar quem está com mensalidade em dia, vencendo hoje ou atrasada, com cobrança pelo WhatsApp e Pix.",
      },
      {
        title: "Chamada demorada antes do treino",
        description:
          "O coach abre o horário no celular, marca quem apareceu em segundos e inclui aluno experimental ou avulso na hora.",
      },
      {
        title: "Planilhas separadas para treino e financeiro",
        description:
          "Centralize grade de turmas, ficha dos alunos, medidas corporais, mensalidades e repasse dos instrutores em um só lugar.",
      },
    ],
    highlights: [
      {
        title: "Grade semanal com controle de lotação",
        description:
          "Monte horários de funcional, crossfit, HIIT e calistenia com limite de alunos por turma e lista de espera.",
      },
      {
        title: "Registro de medidas e desempenho",
        description:
          "Acompanhe peso, cintura, percentual de gordura, flexões e prancha diretamente no perfil do aluno.",
      },
      {
        title: "Cobrança recorrente e Pix com baixa automática",
        description:
          "Envie o link de pagamento pelo WhatsApp e deixe o sistema dar baixa assim que o aluno pagar.",
      },
      {
        title: "Acesso separado para coaches e instrutores",
        description:
          "Sua equipe faz chamada e acompanha os alunos sem ter acesso ao faturamento do box.",
      },
    ],
    faqs: [
      {
        question: "Serve para treinos ao ar livre ou box pequeno?",
        answer:
          "Sim. Como o GestaraHub funciona direto no navegador do celular e tem plano grátis sem limite de alunos, atende desde grupos ao ar livre até boxes estruturados.",
      },
      {
        question: "Os alunos precisam baixar aplicativo?",
        answer:
          "Não. Toda comunicação e envio de link Pix acontece pelo WhatsApp que você já usa.",
      },
      {
        question: "Consigo vender plano mensal e aula avulsa ao mesmo tempo?",
        answer:
          "Sim. Você pode ter alunos matriculados em plano mensal, pacotes de aulas e aulas avulsas ou experimentais na mesma turma.",
      },
    ],
  },
  {
    slug: "escolas-de-danca",
    segmentId: "dance",
    shortLabel: "Escolas de dança",
    seoTitle: "Sistema de Gestão para Escola de Dança e Estúdio de Balé",
    metaDescription:
      "Sistema de gestão de turmas para escolas de dança, balé, dança de salão e ritmos. Controle alunos em várias modalidades, chamada no celular, níveis e mensalidades com Pix.",
    keywords: [
      "sistema para escola de dança",
      "sistema para estúdio de balé",
      "gestão de turmas de dança",
      "controle de mensalidades escola de dança",
    ],
    badge: "Dança e balé",
    headline: "Sistema de gestão para escolas de dança e estúdios de balé",
    subtitle:
      "Gerencie turmas de balé, jazz, dança de salão e ritmos, acompanhe níveis dos alunos, faça chamada pelo celular e receba mensalidades sem dor de cabeça.",
    pains: [
      {
        title: "Alunos matriculados em várias turmas ao mesmo tempo",
        description:
          "Acompanhe todas as modalidades de cada aluno em uma única ficha, com plano único ou por modalidade.",
      },
      {
        title: "Organizar apresentações, festivais e eventos",
        description:
          "Cadastre eventos e workshops extras, controle inscrições e cobranças separadas da mensalidade regular.",
      },
      {
        title: "Calcular pagamento de professores por turma",
        description:
          "Configure regras de repasse por aula dada, por aluno ativo ou percentual e evite horas fechando contas no fim do mês.",
      },
    ],
    highlights: [
      {
        title: "Turmas por modalidade, faixa etária e nível",
        description:
          "Separe baby class, iniciante, intermediário e avançado com controle claro de vagas e horários.",
      },
      {
        title: "Chamada no celular e controle de faltas",
        description:
          "O professor marca presença na sala em segundos e você identifica rapidamente alunos que estão faltando.",
      },
      {
        title: "Mensalidades, pacotes e cobrança via Pix",
        description:
          "Gere mensalidades do mês com um clique e receba via Pix ou cartão com baixa automática.",
      },
      {
        title: "Gestão de workshops e eventos",
        description:
          "Organize oficinas de fim de semana, festivais e aulas especiais com lista de inscritos e controle financeiro.",
      },
    ],
    faqs: [
      {
        question: "Posso matricular o mesmo aluno em balé e jazz?",
        answer:
          "Sim. Um aluno pode participar de quantas turmas e modalidades quiser, tudo centralizado no cadastro dele.",
      },
      {
        question: "Funciona para turmas infantis com dados dos pais?",
        answer:
          "Sim. Você pode registrar os dados do responsável e enviar cobranças e avisos diretamente para o WhatsApp dele.",
      },
      {
        question: "O sistema cobra por aluno cadastrado?",
        answer:
          "Não. O plano grátis não tem limite de alunos nem de turmas.",
      },
    ],
  },
  {
    slug: "escolas-de-musica",
    segmentId: "music",
    shortLabel: "Escolas de música",
    seoTitle: "Sistema de Gestão para Escola de Música e Aulas Particulares",
    metaDescription:
      "Sistema de gestão de turmas e aulas particulares para escolas de música. Organize violão, piano, canto e bateria por módulos, faça chamada no celular e controle mensalidades.",
    keywords: [
      "sistema para escola de música",
      "sistema para professor de música",
      "controle de alunos aula de música",
      "gestão de mensalidades escola de música",
    ],
    badge: "Música",
    headline: "Sistema de gestão para escolas de música e professores particulares",
    subtitle:
      "Organize aulas individuais (1 a 1) e turmas em grupo de violão, piano, canto e bateria. Acompanhe módulos, avaliações, mensalidades e repasse dos professores.",
    pains: [
      {
        title: "Misturar aulas particulares com turmas em grupo",
        description:
          "Configure horários de 1 vaga para aula individual e turmas coletivas de prática em conjunto na mesma agenda.",
      },
      {
        title: "Acompanhar em qual módulo cada aluno está",
        description:
          "Use trilhas de módulos e avaliações para registrar o repertório, notas e evolução de cada estudante.",
      },
      {
        title: "Fechar o repasse de vários professores por hora-aula",
        description:
          "A chamada registrada pelo professor alimenta automaticamente o cálculo de repasse no fim do mês.",
      },
    ],
    highlights: [
      {
        title: "Aulas individuais (1 a 1) e em grupo",
        description:
          "Perfeito para aulas particulares de instrumento e turmas de teoria musical ou prática de banda.",
      },
      {
        title: "Módulos, notas e emissão de certificados",
        description:
          "Acompanhe o progresso por módulos, registre avaliações e emita certificados com código de validação.",
      },
      {
        title: "Mensalidades e pacotes com Pix automático",
        description:
          "Elimine a cobrança manual no WhatsApp: gere o link Pix e deixe o sistema dar baixa sozinho.",
      },
      {
        title: "Repasse automático por aula dada ou aluno",
        description:
          "Defina a regra individual de cada professor de música e visualize o fechamento mensal pronto.",
      },
    ],
    faqs: [
      {
        question: "Serve para professor particular de música que trabalha sozinho?",
        answer:
          "Sim. Você pode usar sozinho no plano grátis para organizar horários, chamadas, evolução e mensalidades dos seus alunos.",
      },
      {
        question: "Consigo emitir certificado de conclusão de módulo?",
        answer:
          "Sim. O GestaraHub permite emitir certificados com QR Code e página pública de verificação.",
      },
      {
        question: "Dá para controlar reposição de aulas individuais?",
        answer:
          "Sim. Você registra presença, falta e aulas avulsas ou de reposição direto na agenda.",
      },
    ],
  },
  {
    slug: "escolas-de-idiomas",
    segmentId: "languages",
    shortLabel: "Idiomas e reforço escolar",
    seoTitle: "Sistema para Escola de Idiomas, Inglês e Reforço Escolar",
    metaDescription:
      "Sistema de gestão de turmas para escolas de idiomas, professores de inglês e reforço escolar. Níveis CEFR (A1 a C2), avaliações, chamada no celular e mensalidades com Pix.",
    keywords: [
      "sistema para escola de idiomas",
      "sistema para curso de inglês",
      "sistema para reforço escolar",
      "gestão de turmas de idiomas",
    ],
    badge: "Idiomas e reforço",
    headline: "Sistema de gestão para escolas de idiomas e reforço escolar",
    subtitle:
      "Organize turmas de inglês, espanhol e aulas de reforço por níveis (A1 a C2), registre notas e frequência no celular e controle mensalidades sem planilhas.",
    pains: [
      {
        title: "Controlar turmas de níveis diferentes e alunos particulares",
        description:
          "Cadastre turmas do básico ao avançado ou aulas 1 a 1 com trilhas prontas no padrão CEFR (A1, A2, B1, B2, C1, C2).",
      },
      {
        title: "Consolidar presença e notas em planilhas soltas",
        description:
          "Registre chamada, provas, trabalhos e médias diretamente na turma e acompanhe o desempenho de cada aluno.",
      },
      {
        title: "Inadimplência crescendo por falta de controle",
        description:
          "Visualize cobranças em aberto, envie lembretes no WhatsApp e ofereça pagamento via Pix ou cartão com baixa automática.",
      },
    ],
    highlights: [
      {
        title: "Trilha de níveis CEFR (A1 a C2) pronta",
        description:
          "Acompanhe exatamente em qual nível cada aluno está e quando está pronto para avançar de turma.",
      },
      {
        title: "Avaliações, notas e certificados",
        description:
          "Lance notas de provas e atividades por turma e emita certificados de conclusão com validação por QR Code.",
      },
      {
        title: "Chamada pelo celular e histórico de frequência",
        description:
          "Cada professor marca presença em segundos e o histórico fica disponível para você e para os responsáveis.",
      },
      {
        title: "Mensalidades ou cursos com valor fechado",
        description:
          "Cobre por mensalidade recorrente, pacote de horas-aula ou semestre fechado parcelado.",
      },
    ],
    faqs: [
      {
        question: "O sistema suporta níveis A1, A2, B1, B2, C1 e C2?",
        answer:
          "Sim. O preset de idiomas já traz o modelo de trilha CEFR pronto, além de permitir criar níveis ou módulos personalizados.",
      },
      {
        question: "Posso lançar notas e avaliações dos alunos?",
        answer:
          "Sim. As modalidades de idiomas e reforço já vêm com avaliações habilitadas para você registrar notas e acompanhar a evolução.",
      },
      {
        question: "Serve para aulas online e presenciais?",
        answer:
          "Sim. Como o sistema é 100% web e funciona no celular ou computador, atende turmas presenciais, híbridas ou online.",
      },
    ],
  },
  {
    slug: "escolas-de-esportes",
    segmentId: "swimming_sports",
    shortLabel: "Natação e escolinhas",
    seoTitle: "Sistema para Escolinha de Natação, Futebol e Esportes",
    metaDescription:
      "Sistema de gestão de turmas para escolinhas de natação, futebol, vôlei, tênis e beach tennis. Chamada na borda da piscina ou quadra, fases de evolução e mensalidades com Pix.",
    keywords: [
      "sistema para escolinha de natação",
      "sistema para escolinha de futebol",
      "sistema para academia de beach tennis",
      "gestão de turmas esportivas",
    ],
    badge: "Natação e esportes",
    headline: "Sistema de gestão para escolinhas de natação e esportes",
    subtitle:
      "Gerencie turmas de natação infantil, hidroginástica, futebol, tênis e beach tennis. Faça chamada pelo celular na quadra ou piscina e controle mensalidades automaticamente.",
    pains: [
      {
        title: "Prancheta molhada na borda da piscina ou na quadra",
        description:
          "O professor faz a chamada em segundos pelo celular, marca aulas experimentais e acompanha quem faltou.",
      },
      {
        title: "Acompanhar evolução por toucas, fases ou categorias",
        description:
          "Use trilhas de fases prontas para natação e esportes, registrando tempos, distâncias e avanços de nível.",
      },
      {
        title: "Cobrar dezenas de pais todo início de mês",
        description:
          "Gere todas as mensalidades do mês de uma vez e envie cobranças com Pix automático pelo WhatsApp.",
      },
    ],
    highlights: [
      {
        title: "Grade por raia, quadra ou faixa etária",
        description:
          "Organize turmas infantis e adultas com limite exato de vagas por horário e lista de espera.",
      },
      {
        title: "Fases de evolução e métricas esportivas",
        description:
          "Registre avanços de fase e tempos de nado ou desempenho físico na ficha de cada aluno.",
      },
      {
        title: "Mensalidades e aulas avulsas",
        description:
          "Controle mensalidades regulares, aulas experimentais, day-use ou pacotes de aulas com Pix automático.",
      },
      {
        title: "Acesso seguro para professores",
        description:
          "Cada professor acessa apenas suas turmas para fazer a chamada, mantendo o financeiro restrito à gestão.",
      },
    ],
    faqs: [
      {
        question: "Funciona bem no celular na borda da piscina ou na quadra?",
        answer:
          "Sim. A tela de chamada foi desenhada para uso rápido no celular com uma mão só, direto do navegador ou instalado como app (PWA).",
      },
      {
        question: "Posso organizar turmas por faixa etária e nível técnico?",
        answer:
          "Sim. Você cria quantas modalidades e turmas precisar, cada uma com seus horários, capacidade e trilha de fases.",
      },
      {
        question: "Como funciona a cobrança das mensalidades dos pais?",
        answer:
          "Você gera as mensalidades do mês e envia o link de Pix ou cartão pelo WhatsApp. Quando o pagamento cai, a baixa é automática.",
      },
    ],
  },
  {
    slug: "cursos-de-gastronomia",
    segmentId: "gastronomy",
    shortLabel: "Cursos de gastronomia",
    seoTitle: "Sistema para Cursos de Gastronomia, Confeitaria e Culinária",
    metaDescription:
      "Sistema de gestão de turmas para escolas e cursos de gastronomia, confeitaria e panificação. Controle vagas, cursos com valor fechado parcelado, presença e certificados.",
    keywords: [
      "sistema para escola de gastronomia",
      "sistema para curso de confeitaria",
      "gestão de turmas de culinária",
      "controle de alunos cursos de gastronomia",
    ],
    badge: "Gastronomia e confeitaria",
    headline: "Sistema de gestão para cursos de gastronomia e confeitaria",
    subtitle:
      "Gerencie turmas práticas de confeitaria, panificação e culinária com limite de bancadas, cursos com valor fechado parcelado, lista de presença e emissão de certificados.",
    pains: [
      {
        title: "Controlar vagas limitadas por bancada",
        description:
          "Defina o número máximo de alunos por turma prática e acompanhe inscritos e lista de espera sem risco de lotar demais.",
      },
      {
        title: "Vender cursos com valor fechado e parcelas",
        description:
          "O GestaraHub suporta cobrança por curso fechado parcelado, além de oficinas avulsas e workshops de um dia.",
      },
      {
        title: "Emitir certificados um por um no final do curso",
        description:
          "Gere certificados prontos para os alunos concluintes com código único e verificação online por QR Code.",
      },
    ],
    highlights: [
      {
        title: "Cursos com valor fechado e parcelamento",
        description:
          "Configure o valor total do curso e divida em parcelas com cobrança via Pix ou cartão e baixa automática.",
      },
      {
        title: "Gestão de workshops e aulas práticas",
        description:
          "Crie turmas recorrentes por módulos ou oficinas pontuais de fim de semana com controle de inscritos.",
      },
      {
        title: "Chamada pelo celular e lista de alunos",
        description:
          "Marque presença em cada aula prática e tenha o histórico completo de participação para certificação.",
      },
      {
        title: "Certificados com verificação por QR Code",
        description:
          "Emita certificados profissionais para seus alunos com página pública de autenticidade.",
      },
    ],
    faqs: [
      {
        question: "O sistema funciona para cursos fechados de poucas semanas, sem mensalidade fixa?",
        answer:
          "Sim. O preset de gastronomia já vem configurado para cursos com valor fechado (à vista ou parcelado), além de suportar workshops pontuais.",
      },
      {
        question: "Posso emitir certificado para quem concluir o curso?",
        answer:
          "Sim. Você emite os certificados direto pelo sistema, com código único e QR Code de validação.",
      },
      {
        question: "Consigo receber o valor do curso por Pix ou cartão?",
        answer:
          "Sim. Com o pagamento online opcional, você gera link de Pix ou cartão para cada parcela e a baixa acontece automaticamente.",
      },
    ],
  },
  {
    slug: "cursos-de-artesanato",
    segmentId: "arts_crafts",
    shortLabel: "Artes e artesanato",
    seoTitle: "Sistema para Ateliês e Cursos de Artes, Cerâmica e Costura",
    metaDescription:
      "Sistema de gestão de turmas para ateliês de cerâmica, pintura, costura e artesanato. Organize turmas, pacotes de aulas ou cursos fechados, chamada no celular e Pix automático.",
    keywords: [
      "sistema para ateliê de cerâmica",
      "sistema para escola de artes",
      "sistema para curso de costura",
      "gestão de turmas de artesanato",
    ],
    badge: "Artes e artesanato",
    headline: "Sistema de gestão para ateliês de artes, cerâmica e costura",
    subtitle:
      "Organize turmas regulares, oficinas de fim de semana e pacotes de aulas para cerâmica, pintura, desenho, costura e crochê — sem cadernos nem planilhas.",
    pains: [
      {
        title: "Misturar alunos de mensalidade, pacote e oficina avulsa",
        description:
          "No mesmo ateliê você combina turmas mensais, pacotes de 4 ou 8 aulas e workshops de valor fechado.",
      },
      {
        title: "Vagas limitadas por torno, mesa ou máquina de costura",
        description:
          "Controle a lotação exata de cada horário e use a lista de espera quando uma turma ficar cheia.",
      },
      {
        title: "Perder tempo cobrando alunos no WhatsApp",
        description:
          "Envie o link de Pix ou cartão em segundos e receba com baixa automática direto na sua conta.",
      },
    ],
    highlights: [
      {
        title: "Flexibilidade total de cobrança",
        description:
          "Venda curso fechado parcelado, mensalidade recorrente ou pacote de aulas que desconta conforme a presença.",
      },
      {
        title: "Organização por módulos e oficinas",
        description:
          "Estruture cursos por módulos (iniciante, intermediário) ou crie eventos pontuais para oficinas temáticas.",
      },
      {
        title: "Chamada rápida no celular",
        description:
          "Registre presenças, faltas e alunos experimentais em poucos toques durante a aula.",
      },
      {
        title: "Plano grátis para começar hoje",
        description:
          "Sem limite de alunos ou turmas e sem precisar cadastrar cartão de crédito.",
      },
    ],
    faqs: [
      {
        question: "Posso usar para um ateliê de cerâmica com pacotes de aulas?",
        answer:
          "Sim. Você pode vender pacotes com quantidade fechada de aulas e a cada chamada o saldo do aluno é atualizado automaticamente.",
      },
      {
        question: "Dá para controlar oficinas avulsas de fim de semana?",
        answer:
          "Sim. O módulo de eventos e cursos permite cadastrar oficinas pontuais, controlar vagas e gerenciar os pagamentos.",
      },
      {
        question: "Preciso pagar mensalidade para usar o GestaraHub?",
        answer:
          "Não. O plano grátis cobre toda a rotina de turmas, alunos, chamada e controle financeiro básico sem limite de alunos.",
      },
    ],
  },
  {
    slug: "cursos-livres",
    segmentId: "beauty_courses",
    shortLabel: "Beleza e cursos livres",
    seoTitle: "Sistema de Gestão para Cursos Livres, Beleza e Formações",
    metaDescription:
      "Sistema de gestão de turmas para cursos livres, estética, maquiagem, oratória e treinamentos. Matrículas, cursos fechados parcelados, chamada no celular e certificados.",
    keywords: [
      "sistema para cursos livres",
      "sistema de gestão de turmas e cursos",
      "sistema para escola de beleza e maquiagem",
      "controle de alunos e certificados cursos livres",
    ],
    badge: "Beleza e cursos livres",
    headline: "Sistema de gestão para cursos livres, beleza e treinamentos",
    subtitle:
      "Gerencie turmas de maquiagem, design de sobrancelhas, manicure, oratória e formações livres. Controle matrículas, parcelas, presença, notas e certificados em um só lugar.",
    pains: [
      {
        title: "Gerenciar várias turmas com datas e parcelas diferentes",
        description:
          "Acompanhe cada turma com sua grade, alunos matriculados, parcelas pagas e pendentes sem se perder em planilhas.",
      },
      {
        title: "Controlar notas, frequência mínima e certificados",
        description:
          "Registre presença no celular, lance avaliações por módulo e emita certificados autenticáveis com QR Code.",
      },
      {
        title: "Dar acesso aos instrutores sem expor o financeiro",
        description:
          "Cada instrutor faz a chamada e acompanha sua turma com login próprio, sem ver faturamento ou inadimplência.",
      },
    ],
    highlights: [
      {
        title: "Cursos fechados, mensalidades ou pacotes",
        description:
          "Adapte a cobrança ao formato de cada curso — à vista, parcelado no Pix/cartão ou mensalidade recorrente.",
      },
      {
        title: "Módulos, avaliações e certificação",
        description:
          "Acompanhe o aproveitamento de cada aluno e gere certificados com código de validação online.",
      },
      {
        title: "Cobrança online com baixa automática",
        description:
          "Gere links de Pix ou cartão por parcela e elimine a conferência manual de comprovantes.",
      },
      {
        title: "Gestão completa sem limite de alunos",
        description:
          "Comece no plano grátis sem cartão de crédito e organize todas as suas turmas em minutos.",
      },
    ],
    faqs: [
      {
        question: "O sistema emite certificados para alunos de cursos livres?",
        answer:
          "Sim. Você emite certificados pelo próprio GestaraHub com QR Code e página pública para validação da autenticidade.",
      },
      {
        question: "Posso parcelar o valor de um curso livre para o aluno?",
        answer:
          "Sim. No modo de curso com valor fechado você divide o valor em quantas parcelas quiser e gera cobranças com Pix ou cartão.",
      },
      {
        question: "Serve para qualquer tipo de curso livre ou treinamento presencial?",
        answer:
          "Sim. Você pode personalizar modalidades, módulos, duração das aulas e regras de cobrança para qualquer área de ensino.",
      },
    ],
  },
];

const BY_SLUG = new Map<string, SegmentLandingPage>(
  SEGMENT_LANDING_PAGES.map((page) => [page.slug, page]),
);

const BY_SEGMENT_ID = new Map<SeoSegmentId, SegmentLandingPage>(
  SEGMENT_LANDING_PAGES.map((page) => [page.segmentId, page]),
);

export function getSegmentLandingBySlug(slug: string): SegmentLandingPage | undefined {
  return BY_SLUG.get(slug);
}

export function getSegmentLandingById(id: ClassesBusinessSegment): SegmentLandingPage | undefined {
  if (id === "custom") return undefined;
  return BY_SEGMENT_ID.get(id);
}
