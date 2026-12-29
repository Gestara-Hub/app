import type { ClassGroup, Id } from "@gestarahub/contracts";
import { addDays, format, subDays } from "date-fns";
import { billingWorld } from "../billing/billingSlices";
import { sessionIdsInRange } from "../classes/classSlices";
import { REMINDER_TRIGGERS } from "./remindersService";
import { AUTOMATIC_TRIGGERS } from "./proImpactRules";
import type { MethodSlice } from "../world/slices";

/**
 * Recortes da comunicacao (doc 19, fases 2 e 3): o historico de um aluno (ficha)
 * le so as mensagens dele; o de um gatilho (painel: parabens, faltas, pacote
 * acabando), so as daquele gatilho. A leitura nao grava mais (os parabens
 * sairam para a rotina), entao nao precisa dos alunos nem dos modelos.
 */
const logs: MethodSlice = async ([filter], load) => {
  const { clientId, trigger } = (filter as { clientId?: Id; trigger?: string } | undefined) ?? {};
  if (clientId) await load.where("messageLogs", "clientId", [clientId]);
  else if (trigger && trigger !== "all") await load.where("messageLogs", "trigger", [trigger]);
  else await load.all("messageLogs");
};

/** Faltas seguidas: so as marcacoes das aulas dos ultimos 120 dias (muda so uma sequencia de mais de 4 meses). */
const STREAK_WINDOW_DAYS = 120;

/**
 * Lembretes (doc product/25): o espaco das cobrancas, as presencas recentes,
 * as mensagens dos tipos com lembrete, os modelos e as substituicoes (o
 * professor ve as faltas dos alunos das turmas em que substitui).
 */
const reminderSources: MethodSlice = async (_args, load) => {
  await billingWorld(load);
  const groups = (await load.all("classGroups")) as unknown as ClassGroup[];
  const today = new Date();
  const ids = sessionIdsInRange(
    groups,
    format(subDays(today, STREAK_WINDOW_DAYS), "yyyy-MM-dd"),
    format(addDays(today, 1), "yyyy-MM-dd"),
  );
  // Pesquisa de satisfacao (doc product/37): os convites e as mensagens de quem deu nota baixa.
  const surveys = await load.all("satisfactionSurveys");
  const lowScore = [...new Set(surveys.filter((s) => typeof s.score === "number" && s.score <= 6).map((s) => String(s.studentId)))];
  await Promise.all([
    load.where("attendances", "sessionId", ids),
    load.where("messageLogs", "trigger", REMINDER_TRIGGERS),
    load.where("messageLogs", "clientId", lowScore),
    load.all("messageTemplates"),
    load.all("scheduleExceptions"),
    // Experimentais sem voltar: as reservas `trial` (matriculas e pacotes ja vem com o resto).
    load.where("reservations", "kind", ["trial"]),
    // Resolver no sistema (doc product/25): dias de evento, inscricoes e chamadas de ontem,
    // documentos da ficha e certificados emitidos (presentes sem certificado).
    load.all("events"),
    load.all("eventSessions"),
    load.all("eventRegistrations"),
    load.all("eventAttendances"),
    load.all("personDocuments"),
    load.all("issuedCertificates"),
  ]);
};

/**
 * Cartao "O Pro trabalhou por voce": as mensagens dos gatilhos automaticos,
 * as cobrancas, os pacotes e so as presencas de quem recebeu "Sentimos sua falta".
 */
const proImpact: MethodSlice = async (_args, load) => {
  const [logs] = await Promise.all([
    load.where("messageLogs", "trigger", AUTOMATIC_TRIGGERS),
    load.all("charges"),
    load.all("studentPackages"),
  ]);
  const absent = [
    ...new Set(
      logs
        .filter((l) => l.trigger === "absence_alert" && typeof l.clientId === "string")
        .map((l) => String(l.clientId)),
    ),
  ];
  await load.where("attendances", "studentId", absent);
};

/** Compositor de nova mensagem: alunos com WhatsApp, turmas ativas e matriculas. */
const composerContext: MethodSlice = async (_args, load) => {
  await Promise.all([
    load.all("users"),
    load.all("clients"),
    load.all("classGroups"),
    load.all("enrollments"),
    load.all("reservations"),
    load.all("scheduleExceptions"),
  ]);
};

/** Pesquisa de satisfacao (doc product/37): alunos, matriculas, convites e o modelo. */
const satisfactionRound: MethodSlice = async (_args, load) => {
  await Promise.all([
    load.all("clients"),
    load.all("enrollments"),
    load.all("satisfactionSurveys"),
    load.all("messageTemplates"),
  ]);
  load.none("messageLogs");
};

const satisfactionResults: MethodSlice = async (_args, load) => {
  await Promise.all([load.all("clients"), load.all("satisfactionSurveys")]);
};

export const communicationSlices: Record<string, MethodSlice> = {
  previewSatisfactionRound: satisfactionRound,
  startSatisfactionRound: satisfactionRound,
  listSatisfactionRounds: satisfactionResults,
  getProImpact: proImpact,
  // Sino e topo (toda pagina): a conexao e a organizacao sao de uma linha so.
  getConnection: async () => undefined,
  listLogs: logs,
  listLogsPaginated: logs,
  listLogGroupsPaginated: logs,
  getComposerContext: composerContext,
  getReminderSources: reminderSources,
  getReminderSummary: reminderSources,
};
