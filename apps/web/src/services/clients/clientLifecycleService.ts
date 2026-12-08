import { addDays, format, parseISO } from "date-fns";
import type { AuditChange, Client, Id, UpdateClient } from "@gestarahub/contracts";
import { plural } from "@gestarahub/core/format";
import { store } from "@/services/world/store";
import { notFoundError, nowIso, writeOp } from "@/services/world/ops";
import { auditLogService } from "../audit/auditLogService";
import {
  cancelCurrentMembershipCharges,
  cancelOpenMembershipCharges,
  chargeStartedMembershipPeriods,
  isPlanlessScholar,
  membershipPeriodTaken,
  studentMembershipTerms,
} from "../billing";
import { clientNoun } from "../world/nouns";
import {
  alignFullCycleDueDay,
  endStudentEnrollments,
  ensurePlanlessScholarCharges,
  initialMembershipCharge,
} from "./clientMembership";
import { NOT_FOUND, clone, todayISO } from "./clientStore";
import { cancelOnlinePaymentsForCharge } from "../onlinePayments";
import { consentFieldsFor, whatsappConsentFieldsFor } from "./clientConsentRules";
import { validateClient, assertCanSetDiscount } from "./clientValidation";

/** Edicao (com efeitos na cobranca) e inativacao do aluno. */
const planNameOf = (id?: Id) => (id ? (store.plans.find((p) => p.id === id)?.name ?? "Plano") : "Sem plano");
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * O que mudou na ficha, para a Auditoria. Nome, plano e vencimento com antes e
 * depois; contato, documento, endereco, responsaveis e observacoes so como
 * "Alterado" (dado pessoal nao vai para a Auditoria).
 */
function clientChanges(before: Client, after: Client): AuditChange[] {
  const changes: AuditChange[] = [];
  if (before.name !== after.name) changes.push({ field: "name", label: "Nome", before: before.name, after: after.name });
  if (before.planId !== after.planId) {
    changes.push({ field: "planId", label: "Plano", before: planNameOf(before.planId), after: planNameOf(after.planId) });
  }
  if (before.dueDay !== after.dueDay) {
    changes.push({ field: "dueDay", label: "Dia de vencimento", before: String(before.dueDay ?? "Padrão"), after: String(after.dueDay ?? "Padrão") });
  }
  if (!same(before.discount, after.discount)) changes.push({ field: "discount", label: "Desconto ou bolsa", before: "Anterior", after: "Alterado" });
  const personal: [keyof Client, string][] = [
    ["phone", "Telefone"],
    ["email", "E-mail"],
    ["cpf", "CPF"],
    ["birthDate", "Data de nascimento"],
    ["address", "Endereço"],
    ["guardians", "Responsáveis"],
    ["notes", "Observações"],
  ];
  for (const [field, label] of personal) {
    if (!same(before[field], after[field])) changes.push({ field, label, before: "Anterior", after: "Alterado" });
  }
  return changes;
}

export const clientLifecycleService = {
  update(id: Id, payload: UpdateClient): Promise<Client> {
    return writeOp(async () => {
      let current = store.clients.find((c) => c.id === id);

      const idx = store.clients.findIndex((c) => c.id === id);
      if (idx === -1) throw notFoundError(NOT_FOUND);
      current = store.clients[idx];
      validateClient(payload, { partial: true, current });
      if (Object.prototype.hasOwnProperty.call(payload, "discount")) assertCanSetDiscount(payload.discount, current.discount);
      const ts = nowIso();
      // A 1a mensalidade do formulario vira cobranca abaixo; nao fica no cadastro.
      // Id, espaco e datas, a graduacao (permissao propria, pelo servico de
      // evolucao) e a autorizacao do menor nao vem do navegador (auditoria de
      // 30/10/2026: antes o atendente gravava qualquer um deles pelo cadastro).
      const {
        initialCharge: _initialCharge,
        cancelCurrentMembershipCharge,
        id: _id,
        organizationId: _organizationId,
        unitId: _unitId,
        createdAt: _createdAt,
        updatedAt: _updatedAt,
        progressions: _progressions,
        minorConsentStatus: _minorConsentStatus,
        minorConsentAt: _minorConsentAt,
        minorConsentBy: _minorConsentBy,
        minorConsentEvidence: _minorConsentEvidence,
        whatsappConsentStatus: _whatsappConsentStatus,
        whatsappConsentAt: _whatsappConsentAt,
        whatsappConsentBy: _whatsappConsentBy,
        // Os meses passados se decidem so no cadastro (pergunta de 31/10/2026).
        chargesFrom: _chargesFrom,
        ...fields
      } = payload as UpdateClient & Partial<Client> & { unitId?: string };
      void [_initialCharge, _id, _organizationId, _unitId, _createdAt, _updatedAt, _progressions];
      void [_minorConsentStatus, _minorConsentAt, _minorConsentBy, _minorConsentEvidence, _chargesFrom];
      void [_whatsappConsentStatus, _whatsappConsentAt, _whatsappConsentBy];
      const updated: Client = {
        ...current,
        ...fields,
        ...consentFieldsFor(payload, current),
        ...whatsappConsentFieldsFor(payload, current),
        updatedAt: ts,
      };
      // Volta do aluno (reativado ou assinatura retomada): a cobranca recomeca
      // na data da volta, pela regra dele (proporcional ou mes cheio). O tempo
      // parado nao e cobrado e o que ja foi cobrado nao se repete.
      const stopped = (c: Client) =>
        c.status !== "active" || c.membershipStatus === "paused" || c.membershipStatus === "canceled";
      const resumed = stopped(current) && !stopped(updated);
      const today = todayISO();
      if (
        resumed &&
        updated.planId &&
        (payload.planStartDate === undefined || payload.planStartDate === current.planStartDate) &&
        (updated.planStartDate ?? "") < today
      ) {
        // Volta dentro de um periodo ja cobrado (pago ou em aberto): recomeca no dia
        // seguinte ao fim dele. Antes recomecava hoje e a regra da sobreposicao pulava
        // o ciclo inteiro (mes cheio, semanal), deixando dias sem cobranca
        // (revisao geral de 31/10/2026, achado V2).
        const coveredUntil = store.charges
          .filter(
            (c) =>
              c.studentId === updated.id &&
              c.kind === "membership" &&
              c.status !== "canceled" &&
              c.periodEnd !== undefined &&
              c.periodEnd >= today,
          )
          .reduce((max, c) => ((c.periodEnd as string) > max ? (c.periodEnd as string) : max), "");
        const dayAfter = coveredUntil ? format(addDays(parseISO(coveredUntil), 1), "yyyy-MM-dd") : today;
        updated.planStartDate = dayAfter > today ? dayAfter : today;
      }
      alignFullCycleDueDay(updated);
      store.clients[idx] = updated;

      // Pausa ou cancelamento da assinatura: periodos que ainda nao comecaram
      // deixam de valer (como na inativacao); o que ja foi usado segue em aberto.
      if (!stopped(current) && stopped(updated) && updated.status === "active") {
        // "Depois do uso": o periodo em uso vira cobranca agora.
        const pausedPlan = current.planId ? store.plans.find((p) => p.id === current.planId) : undefined;
        if (pausedPlan && studentMembershipTerms(current, pausedPlan).timing === "postpaid") {
          chargeStartedMembershipPeriods(current, today);
        }
        cancelOpenMembershipCharges(updated.id, today, "Cancelada na pausa da assinatura");
        // A mensalidade do periodo em curso so sai se o dono escolheu na confirmacao.
        if (cancelCurrentMembershipCharge && updated.membershipStatus === "paused") {
          cancelCurrentMembershipCharges(updated.id, today, "Cancelada na pausa da assinatura");
        }
      }

      // Troca de plano ou de data de inicio: as mensalidades em aberto do
      // arranjo anterior a partir da nova vigencia deixam de valer.
      const planChanged =
        Boolean(updated.planId) &&
        (current.planId !== updated.planId || (!resumed && current.planStartDate !== updated.planStartDate));
      if (planChanged && current.planId && updated.planStartDate) {
        cancelOpenMembershipCharges(updated.id, updated.planStartDate, "Substituída pela troca de plano", {
          inclusive: true,
          replaced: true,
        });
      }
      // Troca da regra (momento do pagamento, entrada no meio do periodo ou dia
      // de vencimento) muda os periodos/vencimentos: as mensalidades em aberto de
      // periodos que ainda nao comecaram saem, e a geracao recria pela regra nova
      // (sem cobrar de novo o que ja foi cobrado).
      // Compara os termos efetivos (regra do aluno ou da academia), para nao
      // cancelar nada quando so muda a forma de guardar a mesma regra.
      const rulePlan = store.plans.find((p) => p.id === updated.planId);
      const beforeTerms = rulePlan ? studentMembershipTerms(current, rulePlan) : undefined;
      const afterTerms = rulePlan ? studentMembershipTerms(updated, rulePlan) : undefined;
      const rulesChanged =
        beforeTerms !== undefined &&
        afterTerms !== undefined &&
        (beforeTerms.strategy !== afterTerms.strategy ||
          beforeTerms.timing !== afterTerms.timing ||
          beforeTerms.dueDay !== afterTerms.dueDay ||
          // Desconto ou bolsa (valor, tipo, validade) muda o valor dos proximos periodos.
          JSON.stringify(current.discount ?? null) !== JSON.stringify(updated.discount ?? null));
      if (!planChanged && rulesChanged && current.planId === updated.planId) {
        cancelOpenMembershipCharges(updated.id, todayISO(), "Substituída pela troca da regra de cobrança", {
          replaced: true,
        });
      }
      if (
        updated.planId &&
        payload.initialCharge &&
        (payload.initialCharge.amountCents > 0 || updated.discount?.scholarship)
      ) {
        const charge = initialMembershipCharge(updated, payload.initialCharge);
        // Mesmo periodo ja cobrado (em qualquer plano, ex.: mes pago no plano
        // antigo) nao gera outra mensalidade.
        const taken =
          charge.periodStart && charge.periodEnd
            ? membershipPeriodTaken(updated.id, updated.planId, {
                periodStart: charge.periodStart,
                periodEnd: charge.periodEnd,
                competence: charge.competence ?? "",
                cycleIndex: charge.cycleIndex ?? 1,
              })
            : false;
        if (!taken) store.charges.push(charge);
      }

      // Bolsista integral sem plano: trocar a bolsa ou sair dela cancela as
      // isentas futuras; continuando bolsista, recria pela regra nova.
      if (
        isPlanlessScholar(current) &&
        (!isPlanlessScholar(updated) ||
          JSON.stringify(current.discount) !== JSON.stringify(updated.discount) ||
          current.planStartDate !== updated.planStartDate)
      ) {
        cancelOpenMembershipCharges(updated.id, todayISO(), "Substituída pela troca da bolsa", {
          replaced: true,
        });
      }
      ensurePlanlessScholarCharges(updated);

      // So quando muda algo, com o que mudou (antes gravava a cada salvar;
      // revisao da Auditoria de 07/12/2026). Dado pessoal aparece como "Alterado".
      const changes = clientChanges(current, updated);
      const reactivated = current.status !== "active" && updated.status === "active";
      if (reactivated || changes.length > 0) {
        auditLogService.record({
          action: reactivated ? "activated" : "updated",
          target: { type: "client", id: updated.id, label: updated.name },
          predicate: `${reactivated ? "reativou" : "atualizou"} o ${clientNoun()} ${updated.name}`,
          changes,
        });
      }
      return clone(updated);
    });
  },

  // remove = inativacao logica; cliente permanece no historico.
  /**
   * Inativa o aluno. Mensalidades de periodos futuros sempre saem. As em aberto
   * de periodos ja iniciados ficam como divida, salvo `cancelOpenCharges`: ai
   * sao canceladas como decisao do usuario (motivo "Aluno inativado"), contam
   * como nao cobradas e podem ser reabertas.
   */
  remove(id: Id, opts: { cancelOpenCharges?: boolean } = {}): Promise<void> {
    return writeOp(async () => {
      let before = store.clients.find((c) => c.id === id);

      const idx = store.clients.findIndex((c) => c.id === id);
      if (idx === -1) throw notFoundError(NOT_FOUND);
      before = store.clients[idx];
      const name = before.name;
      // "Depois do uso": o periodo em uso (ou ja usado e ainda nao gerado) vira
      // cobranca agora, senao se perderia com a geracao pulando inativos.
      const plan = before.planId ? store.plans.find((p) => p.id === before.planId) : undefined;
      const charged =
        before.status === "active" && plan && studentMembershipTerms(before, plan).timing === "postpaid"
          ? chargeStartedMembershipPeriods(before, todayISO())
          : 0;
      store.clients[idx] = {
        ...before,
        status: "inactive",
        updatedAt: nowIso(),
      };
      // Mensalidades de periodos que ainda nao comecaram deixam de valer; o que
      // ja foi usado continua em aberto como divida.
      const canceled = cancelOpenMembershipCharges(id, todayISO(), "Cancelada na inativação do aluno");
      const ended = endStudentEnrollments(id);
      // Escolha do usuario: nao cobrar tambem o que ja estava em aberto.
      let waivedDebt = 0;
      if (opts.cancelOpenCharges) {
        const ts = nowIso();
        for (const c of store.charges) {
          if (c.kind !== "membership" || c.studentId !== id) continue;
          if (c.status !== "pending" && c.status !== "overdue") continue;
          c.status = "canceled";
          c.canceledBy = "user";
          c.cancelReason = "Aluno inativado";
          c.updatedAt = ts;
          cancelOnlinePaymentsForCharge(c.id, "Aluno inativado");
          waivedDebt += 1;
        }
      }
      auditLogService.record({
        action: "inactivated",
        target: { type: "client", id, label: name },
        predicate: `inativou o ${clientNoun()} ${name}${ended > 0 ? `, encerrou ${plural(ended, "matrícula", "matrículas")}` : ""}${charged > 0 ? `, gerou ${plural(charged, "mensalidade do período usado", "mensalidades dos períodos usados")}` : ""}${canceled > 0 ? ` e cancelou ${plural(canceled, "mensalidade futura", "mensalidades futuras")}` : ""}${waivedDebt > 0 ? `; cancelou também ${plural(waivedDebt, "mensalidade em aberto", "mensalidades em aberto")} (não serão cobradas)` : ""}`,
      });
    });
  },
};
