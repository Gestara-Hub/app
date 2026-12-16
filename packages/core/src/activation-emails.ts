/**
 * E-mails automaticos para quem criou o espaco e parou (doc product/33): quem
 * recebe, quando e com que texto. Logica pura; a rotina do painel le o banco e
 * envia. No maximo 2 por espaco, e quem tem aluno matriculado nunca recebe.
 */

export const ACTIVATION_MAX_EMAILS = 2;
/** Dias entre o 1º e o 2º e-mail. */
export const ACTIVATION_GAP_DAYS = 4;
/** Dias sem cadastro novo para dizer que parou no meio. */
export const ACTIVATION_STALLED_DAYS = 3;
/** Espaco criado ha mais tempo que isso nao recebe (religar a rotina nao escreve para os antigos). */
export const ACTIVATION_MAX_AGE_DAYS = 30;

/**
 * Os 3 textos: boas-vindas (`start`), o proximo passo (`class`, `students` ou
 * `enroll`, conforme o que falta) e uma pergunta para quem seguiu parado.
 */
export type ActivationStep = "start" | "class" | "students" | "enroll" | "question";
export const ACTIVATION_STEPS: readonly ActivationStep[] = ["start", "class", "students", "enroll", "question"];

export const ACTIVATION_STEP_LABEL: Record<ActivationStep, string> = {
  start: "Boas-vindas: não cadastrou nada",
  class: "Próximo passo: criar a turma",
  students: "Próximo passo: cadastrar alunos",
  enroll: "Próximo passo: matricular",
  question: "Uma pergunta: seguiu parado",
};

export interface ActivationSpace {
  createdAt: Date;
  classes: number;
  students: number;
  enrollments: number;
  /** Cadastro mais recente de turma, aluno, plano ou pacote; nulo se nao ha nenhum. */
  lastRecordAt: Date | null;
  emailsSent: number;
  /** O 1º e-mail que recebeu; nulo se nenhum. */
  firstStep: ActivationStep | null;
  lastEmailAt: Date | null;
}

/** Dia civil em Brasilia ("2026-12-15"), em numero de dias. */
function brasiliaDayNumber(date: Date): number {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(date);
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
}

/** O e-mail de hoje para o espaco, ou nulo. A rotina so roda em dia util. */
export function activationEmailFor(space: ActivationSpace, now: Date): { step: ActivationStep; attempt: 1 | 2 } | null {
  if (space.enrollments > 0 || space.emailsSent >= ACTIVATION_MAX_EMAILS) return null;
  const daysSince = (date: Date) => brasiliaDayNumber(now) - brasiliaDayNumber(date);
  if (daysSince(space.createdAt) > ACTIVATION_MAX_AGE_DAYS) return null;
  if (space.lastEmailAt && daysSince(space.lastEmailAt) < ACTIVATION_GAP_DAYS) return null;

  const started = space.classes > 0 || space.students > 0;
  const missing: ActivationStep = !started ? "start" : space.classes === 0 ? "class" : space.students === 0 ? "students" : "enroll";
  // Sem turma nem aluno: um dia de folga. No meio do caminho: 3 dias sem cadastro novo.
  const idleSince = space.lastRecordAt && space.lastRecordAt > space.createdAt ? space.lastRecordAt : space.createdAt;
  if (daysSince(idleSince) < (started ? ACTIVATION_STALLED_DAYS : 1)) return null;
  if (space.emailsSent === 0) return { step: missing, attempt: 1 };
  // Comecou depois das boas-vindas e parou: mostra o passo. Seguiu parado: a pergunta. Nunca repete o texto.
  return { step: space.firstStep === "start" && started ? missing : "question", attempt: 2 };
}

/** Nome de quem assina: letras, espaco, ponto, hifen e apostrofo, ate 40. Vazio e a equipe. */
export function isValidSenderName(value: string): boolean {
  return value.length <= 40 && /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(value);
}

/** Areas que comecam por curso, nao por turma (como em `business-segment-presets`). */
const COURSE_AREAS: readonly string[] = ["gastronomy", "arts_crafts", "beauty_courses"];

export function areaStartsWithCourse(area: string | null, customBilling: string | null): boolean {
  return area === "custom" ? customBilling === "course" : COURSE_AREAS.includes(area ?? "");
}

export interface ActivationEmail {
  subject: string;
  /** Carta com a saudacao; linha em branco separa paragrafos. */
  body: string;
  /** Tela do passo. A pergunta vai sem: o unico botao dela e o Fale com a gente (do layout). */
  action?: { label: string; path: string };
}

export function activationEmail(
  step: ActivationStep,
  { firstName, spaceName, senderName, course = false }: { firstName: string; spaceName: string; /** Pessoa que assina; sem ela, a equipe. */ senderName?: string | null; course?: boolean },
): ActivationEmail {
  const letter = (...paragraphs: string[]) => [`Oi, ${firstName}, tudo bem?`, ...paragraphs].join("\n\n");

  if (step === "start") {
    return {
      subject: "Por onde começar no GestaraHub",
      body: letter(
        `Aqui é ${senderName ? `${senderName},` : "a equipe"} do GestaraHub. Que bom ter o ${spaceName} com a gente.`,
        `Uma dica: não precisa cadastrar tudo de uma vez. Comece com ${course ? "um curso" : "uma turma"} e dois ou três alunos. Já dá para fazer a primeira chamada e ver como funciona.`,
        "No menu do seu usuário, a Ajuda mostra o passo a passo de cada tela. Se preferir falar com uma pessoa, escreva pelo botão abaixo ou responda este e-mail.",
      ),
      action: { label: "Começar", path: "/dashboard" },
    };
  }

  if (step === "question") {
    return {
      subject: "O que faltou para você?",
      body: letter(
        `Vimos que o ${spaceName} ficou parado e queríamos entender o motivo. Faltou tempo, ficou confuso ou não era o que você procurava?`,
        "Pode responder este e-mail em uma linha ou escrever pelo botão abaixo. Sua resposta ajuda a melhorar o sistema, e não enviamos mais lembretes depois deste.",
      ),
    };
  }

  const created = course ? "O curso" : "A turma";
  const missing = {
    class: {
      text: `Você já começou a montar o ${spaceName}. O próximo passo é criar ${course ? "o primeiro curso" : "a primeira turma"}.`,
      action: { label: course ? "Criar curso" : "Criar turma", path: "/classes" },
    },
    students: { text: `${created} já está no sistema. Agora falta cadastrar os alunos.`, action: { label: "Cadastrar alunos", path: "/clients" } },
    enroll: { text: `${created} e os alunos já estão no sistema. Agora falta só matricular.`, action: { label: "Matricular alunos", path: "/classes" } },
  }[step];
  return {
    subject: `O próximo passo no ${spaceName}`,
    body: letter(
      missing.text,
      "Travou em alguma parte? Conte onde parou pelo Fale com a gente ou respondendo este e-mail.",
    ),
    action: missing.action,
  };
}
