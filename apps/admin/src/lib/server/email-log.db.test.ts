import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerSql } from "@/test/local";
import { emailCounts, emailSpaceName, listEmails } from "./email-log";

/** Tela E-mails (22/12/2026): e-mail temporário marcado, contagem por tipo e filtro do espaço. */
const db = ownerSql();
let org = "";
const tag = `fp-mail-${Date.now()}`;

beforeAll(async () => {
  const [row] = await db<{ id: string }[]>`insert into public.organizations (name, model) values ('', 'classes') returning id`;
  org = row.id;
  await db`
    insert into public.email_log (organization_id, kind, to_email, subject, status, error, ses_message_id, source) values
      (${org}, 'access_code', ${`a@guerrillamailblock.com`}, ${`${tag} código`}, 'sent', null, 'ses-1', 'app'),
      (${org}, 'access_code', ${`b@gmail.com`}, ${`${tag} código 2`}, 'failed', 'recusado', null, 'app'),
      (${org}, 'invitation', ${`c@gmail.com`}, ${`${tag} convite`}, 'sent', null, 'ses-3', 'admin')`;
});

afterAll(async () => {
  await db`delete from public.email_log where subject like ${`${tag}%`}`;
  await db`delete from public.organizations where id = ${org}`;
});

describe("tela E-mails", () => {
  it("lista com o código do envio, a origem e o e-mail temporário marcado", async () => {
    const { rows } = await listEmails({ q: tag, page: 1 });
    expect(rows).toHaveLength(3);
    const temp = rows.find((row) => row.to_email.startsWith("a@"));
    expect(temp).toMatchObject({ disposable: true, ses_message_id: "ses-1", source: "app", organization_name: "" });
    expect(rows.find((row) => row.to_email.startsWith("b@"))?.disposable).toBe(false);
  });

  it("conta por tipo e as falhas, com os filtros de busca e espaço", async () => {
    const counts = await emailCounts({ q: tag });
    expect(counts.failed).toBe(1);
    expect(counts.byKind).toEqual(
      expect.arrayContaining([
        { kind: "access_code", count: 2 },
        { kind: "invitation", count: 1 },
      ]),
    );
    const onlySpace = await listEmails({ q: tag, space: org, page: 1 });
    expect(onlySpace.rows.every((row) => row.organization_id === org)).toBe(true);
  });

  it("nome do espaço do filtro: vazio continua vazio (a tela mostra 'Espaço sem nome')", async () => {
    expect(await emailSpaceName(org)).toBe("");
    expect(await emailSpaceName("nao-existe")).toBeNull();
  });
});
