import type { MessageTrigger } from "@gestarahub/contracts";

/**
 * Modelos mestres do WhatsApp (18/11/2026, doc technical/07 §1.7): um texto por
 * aviso, igual para todas as areas e todos os espacos. Desde 10/12/2026 todos
 * tem texto proprio (a biblioteca da Meta tinha um texto estranho, "Conta:", e
 * tambem ficava em analise numa conta sem verificacao). Os de cobranca e o de
 * pagamento recebido tem um botao de link para a pagina do aluno. Na Meta, cada
 * modelo tem o nome `<aviso>_v3` (nomes de outra versao sao apagados na sincronizacao).
 *
 * `body` e o texto na Meta, com {{1}}, {{2}}...; `params` diz o que entra em
 * cada posicao, com as variaveis do GestaraHub ({aluno}, {valor}...) ou texto
 * fixo. O texto do espaco (previa, envio assistido e Historico) e o `body` com
 * os `params` no lugar (`masterContent`).
 */

export type MasterTemplateCategory = "UTILITY" | "MARKETING";

/** Tipo de cada variavel na Meta: a biblioteca confere valor e data na hora do envio. */
export type MasterParamType = "TEXT" | "AMOUNT" | "DATE";

export interface MasterTemplate {
  trigger: MessageTrigger;
  /** Nome na conta do WhatsApp do espaco. */
  metaName: string;
  category: MasterTemplateCategory;
  /** Nome do modelo na biblioteca da Meta (so os de cobranca). */
  library?: string;
  /** Texto na Meta, com {{n}}. */
  body: string;
  /** O que entra em cada {{n}}, na ordem. */
  params: string[];
  /** Tipo de cada {{n}} (so a biblioteca confere; os proprios sao todos TEXT). */
  paramTypes?: MasterParamType[];
  /**
   * Formas mais curtas de cada {{n}} de texto da biblioteca, tentadas em ordem
   * quando o valor passa de `LIBRARY_TEXT_PARAM_MAX` (a Meta recusa com #100).
   */
  paramFallbacks?: string[][];
  /**
   * Botao de link para a pagina do aluno (`{link_pagamento}`, sempre em `/p/`):
   * a cobranca (paga online ou mostra o contato do espaco) ou o pagamento feito.
   * Nome que serve com e sem recebimentos online. No envio assistido e no texto
   * livre (sem botao), vira a frase `linkSentence` com o link.
   */
  button?: { label: string; linkSentence: string };
  /** Variaveis que a tela oferece (a previa e o envio assistido). */
  variables: string[];
}

/** Versao dos nomes na Meta: mudar o texto de um modelo pede um nome novo. */
const VERSION = "v5";

/**
 * Versao propria de um modelo que mudou sozinho (os outros seguem `VERSION`).
 * Historico: v3 texto proprio com botao; charge_reminder v4 (a Meta passou a v3
 * para marketing, o assunto era a variavel {referencia}); v5 (10/12/2026) sem
 * artigo antes de {empresa} ("da equipe {empresa}"), que servia so a nome feminino.
 */
const VERSION_OF: Partial<Record<MessageTrigger, string>> = {};

/** Versoes ja usadas, em ordem; as anteriores a de cada modelo saem da Meta. */
const VERSIONS = ["v2", "v3", "v4", "v5"];

function versionOf(trigger: MessageTrigger): string {
  return VERSION_OF[trigger] ?? VERSION;
}

/** Botao da cobranca: paga online ou, sem recebimentos online, ve a cobranca e fala com o espaco. */
export const CHARGE_BUTTON = { label: "Ver cobrança", linkSentence: "Veja a cobrança: {link_pagamento}" } as const;
/** Botao do pagamento recebido: a confirmacao (e o comprovante, quando pago online). */
export const PAYMENT_BUTTON = { label: "Ver pagamento", linkSentence: "Veja o pagamento: {link_pagamento}" } as const;

/** Botao da pesquisa de satisfacao: a pagina da resposta (doc product/37). */
export const SURVEY_BUTTON = { label: "Responder", linkSentence: "Responda aqui: {link_pagamento}" } as const;

/** Modelo proprio: texto com as variaveis do GestaraHub; vira {{n}} na ordem em que aparecem. */
function own(
  trigger: MessageTrigger,
  category: MasterTemplateCategory,
  content: string,
  button?: MasterTemplate["button"],
): MasterTemplate {
  const params: string[] = [];
  const body = content.replace(/\{(\w+)\}/g, (match) => {
    params.push(match);
    return `{{${params.length}}}`;
  });
  const variables = [...new Set(params)];
  return {
    trigger,
    metaName: `${trigger}_${versionOf(trigger)}`,
    category,
    body,
    params,
    variables: button ? [...variables, "{link_pagamento}"] : variables,
    ...(button ? { button } : {}),
  };
}

/** Limite da Meta para cada variavel de texto dos modelos da biblioteca (nenhum mestre usa hoje). */
export const LIBRARY_TEXT_PARAM_MAX = 30;

const LIST: MasterTemplate[] = [
  // Cobranca (10/12/2026): texto proprio, so o fato (valor e vencimento), sem
  // tom de venda, para a Meta manter como utilidade. Botao "Ver cobranca".
  own(
    "billing_before_due",
    "UTILITY",
    "Oi, {aluno}! Aqui é da equipe {empresa}. Passando para lembrar que a mensalidade de {valor} vence em {vencimento}. Se já pagou, desconsidere esta mensagem.",
    CHARGE_BUTTON,
  ),
  own(
    "billing_due_date",
    "UTILITY",
    "Oi, {aluno}! Aqui é da equipe {empresa}. Passando para lembrar que a mensalidade de {valor} vence hoje, {vencimento}. Se já pagou, desconsidere esta mensagem.",
    CHARGE_BUTTON,
  ),
  own(
    "charge_reminder",
    "UTILITY",
    "Oi, {aluno}! Aqui é da equipe {empresa}. Passando para lembrar que sua cobrança de {valor} vence em {vencimento}. Se já pagou, desconsidere esta mensagem.",
    CHARGE_BUTTON,
  ),
  own(
    "billing_after_due",
    "UTILITY",
    "Oi, {aluno}. Aqui é da equipe {empresa}. Ainda não identificamos o pagamento da mensalidade de {valor}, vencida em {vencimento}. Se já pagou, desconsidere esta mensagem.",
    CHARGE_BUTTON,
  ),
  own(
    "billing_critical",
    "UTILITY",
    "Oi, {aluno}. Aqui é da equipe {empresa}. A mensalidade de {valor} está em aberto desde {vencimento}. Se precisar combinar o pagamento, responda esta mensagem. Se já pagou, desconsidere.",
    CHARGE_BUTTON,
  ),

  // Avisos: texto proprio, so informam (utilidade).
  own(
    "payment_received",
    "UTILITY",
    "Oi, {aluno}. A equipe {empresa} confirma o recebimento de {valor} referente à {referencia}. Este aviso é a sua confirmação.",
    PAYMENT_BUTTON,
  ),
  own(
    "event_reminder",
    "UTILITY",
    "Oi, {aluno}! Passando para lembrar que amanhã tem {evento}, {dia} às {horario}. Chegue alguns minutos antes para começarmos no horário. A equipe {empresa} te espera!",
  ),
  own(
    "class_canceled",
    "UTILITY",
    "Oi, {aluno}. Aviso da equipe {empresa}: a aula de hoje foi cancelada. Desculpe o transtorno, nos vemos na próxima aula.",
  ),
  own(
    "schedule_change",
    "UTILITY",
    "Oi, {aluno}. Aviso da equipe {empresa}: o horário da sua turma mudou. Novo horário: {horario}. Responda esta mensagem se tiver alguma dúvida.",
  ),
  own(
    "holiday_notice",
    "UTILITY",
    "Oi, {aluno}. Aviso da equipe {empresa}: no feriado não teremos aula. Bom descanso e até a volta!",
  ),

  // Relacionamento: texto proprio, assumido como marketing.
  own(
    "welcome_student",
    "MARKETING",
    "Seja bem-vindo(a), {aluno}! 🎉 A equipe {empresa} confirma sua matrícula. Qualquer dúvida sobre horários e aulas, é só responder esta mensagem.",
  ),
  own(
    "birthday_greeting",
    "MARKETING",
    "Parabéns pelo seu dia, {aluno}! 🎂 Toda a equipe {empresa} deseja muita saúde e conquistas. Aproveite o seu dia!",
  ),
  own(
    "absence_alert",
    "MARKETING",
    "Oi, {aluno}! Aqui é da equipe {empresa}. Sentimos sua falta nas últimas aulas. Seu lugar continua guardado. Como podemos te ajudar a voltar à rotina?",
  ),
  own(
    "package_ending",
    "MARKETING",
    "Oi, {aluno}! Aqui é da equipe {empresa}. Passando para avisar sobre o seu pacote {pacote}: {restante}. Se quiser renovar e seguir com as aulas, é só responder esta mensagem.",
  ),
  own(
    "level_up",
    "MARKETING",
    "Parabéns, {aluno}! 🎉 A equipe {empresa} comemora sua nova conquista: {nivel}. É resultado da sua dedicação. Continue assim!",
  ),
  own(
    "trial_follow_up",
    "MARKETING",
    "Oi, {aluno}! Aqui é da equipe {empresa}. Foi muito bom ter você na aula experimental. Quer continuar com a gente? Responda esta mensagem que te ajudamos a escolher a turma e o plano.",
  ),
  own(
    "win_back",
    "MARKETING",
    "Oi, {aluno}! Aqui é da equipe {empresa}. Sentimos sua falta por aqui. Que tal voltar? Responda esta mensagem que te ajudamos a achar a turma e o horário que cabem na sua rotina.",
  ),
  own(
    "satisfaction_survey",
    "MARKETING",
    "Oi, {aluno}! Aqui é da equipe {empresa}. Queremos saber como está sua experiência com a gente. São 2 perguntas rápidas, leva menos de 1 minuto.",
    SURVEY_BUTTON,
  ),
];

export const MASTER_TEMPLATES: Partial<Record<MessageTrigger, MasterTemplate>> = Object.fromEntries(
  LIST.map((t) => [t.trigger, t]),
);

export function masterTemplateFor(trigger: MessageTrigger | undefined): MasterTemplate | undefined {
  return trigger ? MASTER_TEMPLATES[trigger] : undefined;
}

/**
 * Nomes antigos na Meta: sem versao (ate 17/11/2026) e as versoes anteriores a
 * de cada modelo (v2 = biblioteca, ate 10/12/2026). A sincronizacao apaga.
 */
export const LEGACY_META_NAMES: readonly string[] = LIST.flatMap((t) => [
  t.trigger,
  ...VERSIONS.slice(0, VERSIONS.indexOf(versionOf(t.trigger))).map((v) => `${t.trigger}_${v}`),
]);

/**
 * Texto do espaco: o `body` com os `params` no lugar ({aluno}, {valor}...). Nos
 * avisos com botao, uma linha com o link: vale no envio assistido e no texto
 * livre da janela de 24 horas, que nao tem botao (sem link, `fillMessage` tira
 * a frase). Pelo modelo da Meta, o link vai no botao e esta linha nao sai.
 */
export function masterContent(template: MasterTemplate): string {
  const text = template.body.replace(/\{\{(\d+)\}\}/g, (_, n: string) => template.params[Number(n) - 1] ?? "");
  return template.button ? `${text}\n\n${template.button.linkSentence}` : text;
}

/** Uma variavel com os valores no lugar, sem quebra de linha nem espaco duro; null se falta valor. */
function fillParam(param: string, values: Record<string, string | undefined>): string | null {
  let missing = false;
  const filled = param.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    if (value === undefined || value.trim() === "") missing = true;
    return value ?? "";
  });
  // Sem quebra de linha nem espaco duro: a Meta recusa e o tipo valor nao aceita.
  const clean = filled.replace(/[\n\t]+/g, " ").replace(/\u00a0/g, " ").replace(/ {2,}/g, " ").trim();
  return missing || !clean ? null : clean;
}

/** Nomes curtos do aluno para as variaveis de texto da biblioteca. */
function shortNames(name: string | undefined): Record<string, string | undefined> {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return {};
  return {
    aluno_curto: words.length > 1 ? `${words[0]} ${words[words.length - 1]}` : words[0],
    primeiro_nome: words[0],
  };
}

/**
 * Valor de cada {{n}} para o envio; null se falta algum (a Meta recusa variavel
 * vazia). Nos modelos da biblioteca, a variavel de texto que passa de
 * `LIBRARY_TEXT_PARAM_MAX` usa a primeira forma curta que cabe; nenhuma cabe, null.
 */
export function masterParams(template: MasterTemplate, values: Record<string, string | undefined>): string[] | null {
  const all = template.library ? { ...shortNames(values.aluno), ...values } : values;
  const params: string[] = [];
  for (const [i, param] of template.params.entries()) {
    const limited = Boolean(template.library) && (template.paramTypes?.[i] ?? "TEXT") === "TEXT";
    const options = limited ? [param, ...(template.paramFallbacks?.[i] ?? [])] : [param];
    let chosen: string | null = null;
    for (const option of options) {
      const filled = fillParam(option, all);
      if (filled === null) {
        if (option === param) return null;
        continue;
      }
      if (!limited || [...filled].length <= LIBRARY_TEXT_PARAM_MAX) {
        chosen = filled;
        break;
      }
    }
    if (chosen === null) return null;
    params.push(chosen);
  }
  return params;
}

/**
 * Final do endereco do botao de link ("Ver cobrança", "Ver pagamento"): o que vem depois de `/p/` na pagina
 * de pagamento do aluno (`/p/<codigo>` ou `/p/c/<cobranca>`). Link de fora (sem
 * `/p/`): sem botao.
 */
export function paymentButtonSuffix(link: string | undefined): string | null {
  if (!link) return null;
  const at = link.indexOf("/p/");
  if (at < 0) return null;
  const suffix = link.slice(at + 3).trim();
  return suffix || null;
}

/**
 * Inicio do endereco do botao na Meta (fixo ao criar o modelo). Endereco local
 * (localhost) nao vale para a Meta: usa o do site.
 */
export function paymentButtonBase(appUrl: string | undefined): string {
  const base = (appUrl ?? "").replace(/\/+$/, "");
  if (/^https:\/\//.test(base) && !/localhost|127\.0\.0\.1|\.local\b/.test(base)) return `${base}/p/`;
  return "https://gestarahub.com.br/p/";
}
