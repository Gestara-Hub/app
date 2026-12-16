import "server-only";
import { platformTextDef } from "@gestarahub/contracts";
import { fillTeamMessagePlaceholders, renderTeamMessageEmail } from "@gestarahub/core/email-layouts";
import { supportLinkUrl } from "@gestarahub/core/support-link";
import { formatProtocol } from "@gestarahub/core/support-protocol";
import { sendEmail } from "./email";
import { getEnv } from "./env";
import { readPlatformTexts } from "./platform-settings";
import { openTeamMessageThreads } from "./support";
import { listSpaceUsers } from "./user-two-factor";

/**
 * Mensagem da equipe (doc technical/26 §23): carta de uma pessoa da equipe ao
 * dono e, se quem escreve marcar, aos gerentes do espaco. Cada pessoa tem a
 * propria conversa (o "Fale com a gente" so mostra a conversa a quem participa
 * dela) e recebe o proprio e-mail.
 */
export interface TeamMessageRecipient {
  userId: string;
  name: string;
  email: string;
  profile: "owner" | "manager";
}

/** Quem pode receber: donos e gerentes ativos, com login. O dono principal vem primeiro. */
export async function listTeamMessageRecipients(organizationId: string, mainOwnerId: string | null): Promise<TeamMessageRecipient[]> {
  const rank = (r: TeamMessageRecipient) => (r.userId === mainOwnerId ? 0 : r.profile === "owner" ? 1 : 2);
  return (await listSpaceUsers(organizationId))
    .filter((u) => u.status === "active" && u.email && (u.userId === mainOwnerId || (u.authUserId && (u.profile === "owner" || u.profile === "manager"))))
    .map((u) => ({ userId: u.userId, name: u.name || u.email, email: u.email, profile: u.profile as TeamMessageRecipient["profile"] }))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "pt-BR"));
}

export interface TeamMessageResult {
  recipient: TeamMessageRecipient;
  threadId: string;
  emailed: boolean;
}

/** Abre todas as conversas de uma vez (ou nenhuma) e so entao manda os e-mails. */
export async function sendTeamMessage(input: {
  space: { id: string; name: string; planTier: string };
  recipients: TeamMessageRecipient[];
  subject: string;
  body: string;
  admin: { id: string; name: string };
}): Promise<TeamMessageResult[]> {
  const { space, admin } = input;
  const letters = input.recipients.map((recipient) => {
    const values = { firstName: recipient.name.split(" ")[0] || recipient.name, spaceName: space.name };
    return { recipient, subject: fillTeamMessagePlaceholders(input.subject, values), body: fillTeamMessagePlaceholders(input.body, values) };
  });
  const threads = await openTeamMessageThreads(
    letters.map(({ recipient, subject, body }) => ({
      organizationId: space.id,
      userId: recipient.userId,
      userName: recipient.name,
      userEmail: recipient.email,
      planTier: space.planTier,
      subject,
      body,
      adminId: admin.id,
      adminName: admin.name,
    })),
  );

  const supportUrl = supportLinkUrl(getEnv().WEB_APP_URL);
  const supportEmail =
    (await readPlatformTexts()).find((t) => t.def.key === "contact.support_email")?.value || platformTextDef("contact.support_email").defaultValue;
  const results: TeamMessageResult[] = [];
  for (const [index, { recipient, subject, body }] of letters.entries()) {
    const protocol = formatProtocol(threads[index].number);
    const emailed = await sendEmail({
      kind: "team_message",
      organizationId: space.id,
      to: { email: recipient.email, name: recipient.name },
      from: { email: supportEmail, name: `${admin.name} · GestaraHub` },
      replyTo: supportEmail,
      subject,
      html: (icon) => renderTeamMessageEmail({ subject, body, senderName: admin.name, protocol, supportUrl, icon }),
      text: [
        body,
        "",
        admin.name,
        "Equipe GestaraHub",
        "",
        `Para responder, é só responder este e-mail ou escrever pelo Fale com a gente: ${supportUrl}`,
        `Protocolo ${protocol}`,
      ].join("\n"),
    });
    results.push({ recipient, threadId: threads[index].id, emailed });
  }
  return results;
}
