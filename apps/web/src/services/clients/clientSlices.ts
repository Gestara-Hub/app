import type { ClassGroup, Id } from "@gestarahub/contracts";
import { addDays, format, subDays } from "date-fns";
import type { MethodSlice, SliceLoader } from "../world/slices";
import { sessionIdsInRange } from "../classes/classSlices";

/** Aluno em risco: 90 dias de chamada (30 recentes e 60 antes). */
const RISK_WINDOW_DAYS = 90;

/**
 * Recortes dos metodos de alunos (doc 19, fase 2). A lista de alunos so le o
 * cadastro dos alunos (sem presencas, cobrancas ou mensagens); o resumo da
 * ficha le so o que e daquele aluno.
 */
const clientsOnly: MethodSlice = async (_args, load) => {
  await Promise.all([load.all("clients"), teacherRoster(load)]);
};

/**
 * O professor so ve os alunos das turmas dele (titular ou substituto de alguma
 * aula): as turmas, as alteracoes de aula e, dessas turmas, matriculas e
 * reservas. Sem isso o recorte relia o espaco inteiro (sobra do smoke de 31/10/2026).
 */
export async function teacherRoster(load: SliceLoader): Promise<void> {
  const teacherId = load.teacherId;
  if (teacherId === undefined) return;
  const [groups, , exceptions] = await Promise.all([
    load.all("classGroups"),
    load.all("users"),
    load.all("scheduleExceptions"),
  ]);
  const classIds = new Set(groups.filter((g) => g.instructorId === teacherId).map((g) => String(g.id)));
  for (const e of exceptions) {
    if (e.kind === "changed" && e.instructorId === teacherId && e.classGroupId) classIds.add(String(e.classGroupId));
  }
  await Promise.all([
    load.where("enrollments", "classGroupId", [...classIds]),
    load.where("reservations", "classGroupId", [...classIds]),
  ]);
}

/** Experimental e conversao: reservas `trial`, matriculas, pacotes e turmas (nomes). */
const trialsWorld: MethodSlice = async (_args, load) => {
  await Promise.all([
    load.all("clients"),
    load.where("reservations", "kind", ["trial"]),
    load.all("enrollments"),
    load.all("studentPackages"),
    load.all("classGroups"),
  ]);
};

/** Visitantes: inscricoes em evento e tudo que tira o aluno de visitante. */
const visitorsWorld: MethodSlice = async (_args, load) => {
  await Promise.all([
    load.all("clients"),
    load.all("eventRegistrations"),
    load.all("enrollments"),
    load.all("studentPackages"),
    load.where("reservations", "kind", ["trial"]),
  ]);
};

/**
 * Aluno em risco (doc product/35): matriculas, chamadas dos ultimos 90 dias,
 * cobrancas e pacotes (e o recorte do professor).
 */
const riskWorld: MethodSlice = async (_args, load) => {
  const [groups] = await Promise.all([
    load.all("classGroups"),
    load.all("clients"),
    load.all("enrollments"),
    load.all("charges"),
    load.all("studentPackages"),
    teacherRoster(load),
  ]);
  const today = new Date();
  await load.where(
    "attendances",
    "sessionId",
    sessionIdsInRange(groups as unknown as ClassGroup[], format(subDays(today, RISK_WINDOW_DAYS), "yyyy-MM-dd"), format(addDays(today, 1), "yyyy-MM-dd")),
  );
};

/** Ex-aluno (doc product/36): matriculas e pacotes (e o recorte do professor). */
const formerWorld: MethodSlice = async (_args, load) => {
  await Promise.all([load.all("clients"), load.all("enrollments"), load.all("studentPackages"), teacherRoster(load)]);
};

/** A lista com o filtro de experimental, de visitante, de risco ou de ex-aluno precisa do mesmo recorte. */
const clientsList: MethodSlice = async (args, load) => {
  const filter = args[0] as { trial?: string; visitor?: boolean; risk?: boolean; former?: boolean } | undefined;
  if (filter?.trial) await trialsWorld(args, load);
  if (filter?.visitor) await visitorsWorld(args, load);
  if (filter?.risk) await riskWorld(args, load);
  if (filter?.former) await formerWorld(args, load);
  if (!filter?.trial && !filter?.visitor && !filter?.risk && !filter?.former) await clientsOnly(args, load);
};

/** Tudo de um aluno: cadastro, matriculas, presencas, cobrancas, pacotes, mensagens e reservas. */
export async function oneStudent(studentId: Id, load: SliceLoader): Promise<void> {
  await Promise.all([
    load.all("classGroups"),
    load.all("categories"),
    load.all("professionals"),
    load.all("plans"),
    load.all("lessonPackages"),
    load.all("users"),
    load.where("clients", "id", [studentId]),
    load.where("enrollments", "studentId", [studentId]),
    load.where("attendances", "studentId", [studentId]),
    load.where("charges", "studentId", [studentId]),
    load.where("studentPackages", "studentId", [studentId]),
    load.where("messageLogs", "clientId", [studentId]),
    load.where("reservations", "studentId", [studentId]),
  ]);
  load.none("auditLog");
}

/** Certificado de graduacao (doc 21 §1.6): o aluno inteiro e o certificado ja emitido do registro. */
async function graduationCertificate([studentId, promotionId]: unknown[], load: SliceLoader): Promise<void> {
  await oneStudent(studentId as Id, load);
  await load.where("issuedCertificates", "promotionId", [promotionId as Id]);
}

export const clientSlices: Record<string, MethodSlice> = {
  list: clientsList,
  listOptions: clientsOnly,
  // So os alunos pedidos; usuarios, turmas, substituicoes, matriculas e reservas
  // deles bastam para a visao do professor (so os alunos das turmas dele).
  listByIds: async ([ids], load) => {
    const studentIds = (ids as Id[] | undefined) ?? [];
    await Promise.all([
      load.where("clients", "id", studentIds),
      load.all("users"),
      load.all("classGroups"),
      load.all("scheduleExceptions"),
      load.where("enrollments", "studentId", studentIds),
      load.where("reservations", "studentId", studentIds),
    ]);
  },
  listPaginated: clientsList,
  listTrials: trialsWorld,
  listVisitorIds: visitorsWorld,
  listAtRisk: riskWorld,
  listFormer: formerWorld,
  // Previa do editor com uma graduacao real: todos os alunos (historico), turmas e matriculas (recorte do professor).
  listGraduations: async (_args, load) => {
    await Promise.all([load.all("clients"), load.all("categories"), load.all("classGroups"), load.all("enrollments")]);
  },
  previewGraduationCertificate: graduationCertificate,
  getGraduationCertificate: graduationCertificate,
  cancelGraduationCertificate: graduationCertificate,
};

export const studentSummarySlices: Record<string, MethodSlice> = {
  getStudentSummary: async ([id], load) => oneStudent(id as Id, load),
};
