import { forbiddenError } from "@gestarahub/core/api-error";
import type { GeneratedReportData, ReportFilter, ReportMetadata, ReportType } from "@gestarahub/contracts";
import { notFoundError, readOp } from "@/services/world/ops";
import { delegateAll } from "../world/delegate";
import { CATALOG, REPORT_PERMISSION, actorCanSee } from "./reportCatalog";
import { buildAttendanceSheet, buildMonthlyBirthdays, buildStudentsRoster } from "./operationalReports";
import {
  buildBillingStatement,
  buildCourseSummary,
  buildIncomeStatement,
  buildPackageSummary,
} from "./financialReports";
import { buildChurnRetention } from "./retentionReport";
import { buildTrialConversion } from "./trialConversionReport";
import { buildEventsSummary } from "./eventsReport";
import { competenceLongLabel } from "@/lib/documents/format";
import { dateInSpace } from "@gestarahub/core/date";

export const reportsServiceImpl = {
  getCatalog(): Promise<ReportMetadata[]> {
    return readOp(() =>
      CATALOG.filter((r) => actorCanSee(r.type)).map((r) => ({
        ...r,
        permissionRequired: REPORT_PERMISSION[r.type],
      })),
    );
  },

  generateReport(type: ReportType, filter: ReportFilter = {}): Promise<GeneratedReportData> {
    return readOp(async () => {
      if (!actorCanSee(type)) {
        throw forbiddenError("Você não tem permissão para ver este relatório.");
      }
      // Mes local (toISOString daria o mes seguinte depois das 21h no Brasil).
      const competence = filter.competence || dateInSpace().slice(0, 7);
      // "Dezembro de 2026" (23/12/2026; antes "Competência 12/2026").
      const periodLabel = competenceLongLabel(competence);

      const context = { competence, periodLabel, filter };
      switch (type) {
        case "attendance_sheet":
          return buildAttendanceSheet(context);
        case "students_roster":
          return buildStudentsRoster(context);
        case "billing_statement":
          return buildBillingStatement(context);
        case "course_summary":
          return buildCourseSummary(context);
        case "package_summary":
          return buildPackageSummary(context);
        case "monthly_birthdays":
          return buildMonthlyBirthdays(context);
        case "financial_income_statement":
          return buildIncomeStatement(context);
        case "churn_retention":
          return buildChurnRetention(context);
        case "trial_conversion":
          return buildTrialConversion(context);
        case "events_summary":
          return buildEventsSummary(context);
        default:
          throw notFoundError("Relatório não encontrado.");
      }
    });
  },
};

/** Conta real no navegador: roda no servidor sobre o banco (doc 15, fatia 2). */
export const reportsService = delegateAll("reports", reportsServiceImpl);
