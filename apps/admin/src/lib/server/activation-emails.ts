import "server-only";
import { activationEmail, activationEmailFor, areaStartsWithCourse, type ActivationStep } from "@gestarahub/core/activation-emails";
import { renderTeamMessageEmail } from "@gestarahub/core/email-layouts";
import { supportLinkUrl } from "@gestarahub/core/support-link";
import { platformTextDef } from "@gestarahub/contracts";
import { sql } from "./db";
import { sendEmail } from "./email";
import { getEnv } from "./env";
import { readPlatformTexts, readSettingRows } from "./platform-settings";

/**
 * E-mails automaticos para quem criou o espaco e parou (doc product/33). Quem
 * recebe e o texto saem de `@gestarahub/core/activation-emails`; aqui ficam a
 * configuracao (liga e desliga), a rotina e o "Parar automáticos" por espaco.
 */

const SETTINGS_KEY = "activation_emails";

export interface ActivationSettings {
  enabled: boolean;
  /** So recebem os espacos criados depois da primeira vez que foi ligado. */
  since: Date | null;
  /** Quem assina (campo em Configurações); nulo assina "Equipe GestaraHub". */
  senderName: string | null;
}

export async function readActivationSettings(): Promise<ActivationSettings> {
  const value = (await readSettingRows()).find((r) => r.key === SETTINGS_KEY)?.value as
    | { enabled?: boolean; since?: string; signature?: string }
    | undefined;
  return {
    enabled: value?.enabled === true,
    since: value?.since ? new Date(value.since) : null,
    senderName: value?.signature || null,
  };
}

export async function writeActivationSettings(change: { enabled?: boolean; senderName?: string | null }): Promise<void> {
  const before = await readActivationSettings();
  const enabled = change.enabled ?? before.enabled;
  const senderName = change.senderName === undefined ? before.senderName : change.senderName;
  const since = before.since ?? (enabled ? new Date() : null);
  const value = {
    enabled,
    ...(since ? { since: since.toISOString() } : {}),
    ...(senderName ? { signature: senderName } : {}),
  };
  await sql()`
    insert into platform.settings (key, value, updated_at) values (${SETTINGS_KEY}, ${sql().json(value)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

interface Candidate {
  organization_id: string;
  name: string;
  created_at: Date;
  area: string | null;
  custom_billing: string | null;
  owner_name: string | null;
  owner_email: string;
  classes: number;
  students: number;
  enrollments: number;
  last_record_at: Date | null;
  emails_sent: number;
  first_step: ActivationStep | null;
  last_email_at: Date | null;
}

/** Teto por execucao: o que passar disso sai no proximo dia util. */
const MAX_PER_RUN = 50;

/** Uma passada da rotina. Desligada, nao le nem envia nada. */
export async function runActivationEmails(now: Date = new Date()): Promise<{ enabled: boolean; sent: number; failed: number }> {
  const settings = await readActivationSettings();
  if (!settings.enabled || !settings.since) return { enabled: false, sent: 0, failed: 0 };

  const candidates = await sql()<Candidate[]>`select * from platform.activation_candidates(${settings.since})`;
  const due = candidates.flatMap((space) => {
    const next = activationEmailFor(
      {
        createdAt: space.created_at,
        classes: space.classes,
        students: space.students,
        enrollments: space.enrollments,
        lastRecordAt: space.last_record_at,
        emailsSent: space.emails_sent,
        firstStep: space.first_step,
        lastEmailAt: space.last_email_at,
      },
      now,
    );
    return next ? [{ space, next }] : [];
  });
  if (due.length === 0) return { enabled: true, sent: 0, failed: 0 };

  const appUrl = getEnv().WEB_APP_URL.replace(/\/+$/, "");
  const supportEmail =
    (await readPlatformTexts()).find((t) => t.def.key === "contact.support_email")?.value || platformTextDef("contact.support_email").defaultValue;
  const senderName = settings.senderName;
  const supportUrl = supportLinkUrl(appUrl);

  let sent = 0;
  let failed = 0;
  for (const { space, next } of due.slice(0, MAX_PER_RUN)) {
    // Reserva antes de enviar: execucao repetida encontra a linha e nao manda de novo.
    const [claim] = await sql()<{ unsubscribe_token: string }[]>`
      insert into platform.activation_emails (organization_id, attempt, step)
      values (${space.organization_id}, ${next.attempt}, ${next.step})
      on conflict (organization_id, attempt) do nothing
      returning unsubscribe_token`;
    if (!claim) continue;

    const ownerName = space.owner_name?.trim() || space.owner_email;
    const email = activationEmail(next.step, {
      firstName: ownerName.split(/\s+/)[0],
      spaceName: space.name,
      senderName,
      course: areaStartsWithCourse(space.area, space.custom_billing),
    });
    const action = email.action ? { label: email.action.label, url: `${appUrl}${email.action.path}` } : undefined;
    const unsubscribeUrl = `${appUrl}/p/dicas/${claim.unsubscribe_token}`;
    const ok = await sendEmail({
      kind: "activation_tip",
      organizationId: space.organization_id,
      to: { email: space.owner_email, name: ownerName },
      from: { email: supportEmail, name: senderName ? `${senderName} · GestaraHub` : "Equipe GestaraHub" },
      replyTo: supportEmail,
      subject: email.subject,
      html: (icon) =>
        renderTeamMessageEmail({
          subject: email.subject,
          body: email.body,
          senderName,
          supportUrl,
          action,
          unsubscribeUrl,
          icon,
        }),
      text: [
        email.body,
        "",
        ...(action ? [`${action.label}: ${action.url}`] : []),
        `Fale com a gente: ${supportUrl}`,
        "",
        ...(senderName ? [senderName] : []),
        "Equipe GestaraHub",
        "",
        `Não quero receber estas dicas: ${unsubscribeUrl}`,
      ].join("\n"),
    });
    await sql()`
      update platform.activation_emails set delivered_to_ses = ${ok}
       where organization_id = ${space.organization_id} and attempt = ${next.attempt}`;
    if (ok) sent += 1;
    else failed += 1;
  }
  return { enabled: true, sent, failed };
}

export interface SpaceActivation {
  stopped: { at: Date; by: "owner" | "team"; adminName: string | null } | null;
}

/** Se os automaticos estao parados no espaco (o que saiu aparece na lista de e-mails). */
export async function readSpaceActivation(organizationId: string): Promise<SpaceActivation> {
  const [stop] = await sql()<{ stopped_at: Date; stopped_by: "owner" | "team"; admin_name: string | null }[]>`
    select stopped_at, stopped_by, admin_name from platform.activation_email_stops where organization_id = ${organizationId}`;
  return { stopped: stop ? { at: stop.stopped_at, by: stop.stopped_by, adminName: stop.admin_name } : null };
}

export async function stopSpaceActivation(organizationId: string, adminName: string): Promise<void> {
  await sql()`insert into platform.activation_email_stops (organization_id, stopped_by, admin_name)
              values (${organizationId}, 'team', ${adminName}) on conflict (organization_id) do nothing`;
}

/** Volta a permitir. So o que a equipe parou: o pedido do dono vale sempre. */
export async function resumeSpaceActivation(organizationId: string): Promise<boolean> {
  const rows = await sql()`delete from platform.activation_email_stops where organization_id = ${organizationId} and stopped_by = 'team' returning 1`;
  return rows.length > 0;
}
