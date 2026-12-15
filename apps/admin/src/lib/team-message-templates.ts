/**
 * Textos prontos da "Mensagem da equipe" (15/12/2026). `{nome}` vira o primeiro
 * nome do dono e `{espaço}` o nome do espaço na hora do envio. As respostas
 * prontas do Suporte (macros) também aparecem no seletor, só com o texto.
 */
export interface TeamMessageTemplate {
  id: string;
  title: string;
  subject: string;
  body: string;
}

export const TEAM_MESSAGE_TEMPLATES: readonly TeamMessageTemplate[] = [
  {
    id: "welcome-not-started",
    title: "Boas-vindas a quem ainda não começou",
    subject: "Obrigado por criar seu espaço no GestaraHub",
    body: [
      "Oi, {nome}, tudo bem?",
      "Vi que você criou o {espaço} no GestaraHub e quis agradecer pessoalmente pela confiança.",
      "Ficou alguma dúvida ou algo travou na hora de começar? Se quiser, posso montar com você a primeira turma e cadastrar os alunos juntos, numa chamada rápida.",
      "É só responder este e-mail que eu te ajudo.",
      "Um abraço,",
    ].join("\n\n"),
  },
];
