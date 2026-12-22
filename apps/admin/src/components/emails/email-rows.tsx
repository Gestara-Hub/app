"use client";

import { useState } from "react";
import Link from "next/link";
import { emailKindLabel } from "@gestarahub/core/email-log";
import { ListContainer, ListRow } from "@/components/shared/list";
import { CopyCode } from "@/components/shared/copy-code";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { brasiliaDateTime, brasiliaTime, dayHeading, groupByDay, spaceLabel } from "@/lib/email-days";
import { EMAIL_SOURCE_LABEL, EMAIL_STATUS_LABEL, type EmailLogRow } from "@/lib/email-filters";

/**
 * Registro de envios (22/12/2026): agrupado por dia com a hora exata, duas
 * linhas por e-mail, etiqueta só quando algo foge do normal (falhou, e-mail
 * temporário) e gaveta com os dados do envio ao clicar. Na tela "E-mails" (com
 * o espaço) e na aba do espaço.
 */
export function EmailRows({ rows, showSpace = false, emptyState }: { rows: EmailLogRow[]; showSpace?: boolean; emptyState?: React.ReactNode }) {
  const [open, setOpen] = useState<EmailLogRow | null>(null);
  if (rows.length === 0) return <ListContainer emptyState={emptyState}>{null}</ListContainer>;
  return (
    <>
      <div className="space-y-4">
        {groupByDay(rows).map((group) => (
          <section key={group.day} className="space-y-1.5">
            <h3 className="px-1 text-xs font-medium text-muted-foreground">{dayHeading(group.day)}</h3>
            <ListContainer>
              {group.rows.map((row) => (
                <ListRow key={row.id} onClick={() => setOpen(row)} aria-label={`Ver o envio: ${row.subject}`} className="py-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-0.5">
                      <p className="min-w-0 break-words font-medium">{row.subject}</p>
                      <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                        <span>{emailKindLabel(row.kind)}</span>
                        <span aria-hidden>·</span>
                        <span className="break-all">{row.to_email}</span>
                        {showSpace && row.organization_id ? (
                          <>
                            <span aria-hidden>·</span>
                            <Link
                              href={`/spaces/${row.organization_id}?tab=emails`}
                              onClick={(event) => event.stopPropagation()}
                              className="break-words underline underline-offset-2 hover:text-foreground"
                            >
                              {spaceLabel(row.organization_name, row.organization_id)}
                            </Link>
                          </>
                        ) : null}
                      </p>
                      {row.status === "failed" && row.error ? <p className="min-w-0 break-words text-xs text-destructive">Motivo: {row.error}</p> : null}
                    </div>
                    <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 text-xs text-muted-foreground">
                      {row.disposable ? (
                        <Badge variant="outline" className="border-destructive/40 font-normal text-destructive">
                          E-mail temporário
                        </Badge>
                      ) : null}
                      {row.status === "failed" ? (
                        <Badge variant="destructive" className="font-normal">
                          {EMAIL_STATUS_LABEL.failed}
                        </Badge>
                      ) : null}
                      <time dateTime={new Date(row.created_at).toISOString()} className="tabular-nums">
                        {brasiliaTime(new Date(row.created_at))}
                      </time>
                    </span>
                  </div>
                </ListRow>
              ))}
            </ListContainer>
          </section>
        ))}
      </div>
      <EmailDetails row={open} showSpace={showSpace} onClose={() => setOpen(null)} />
    </>
  );
}

/** Gaveta com os dados do envio. O texto do e-mail não fica guardado (tem dados pessoais). */
function EmailDetails({ row, showSpace, onClose }: { row: EmailLogRow | null; showSpace: boolean; onClose: () => void }) {
  return (
    <Sheet open={Boolean(row)} onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <SheetContent side="right" className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-md">
        {row ? (
          <>
            <SheetHeader className="shrink-0 border-b p-5 pr-12 text-left">
              <SheetTitle className="break-words text-lg">{row.subject}</SheetTitle>
              <SheetDescription>{emailKindLabel(row.kind)}</SheetDescription>
            </SheetHeader>
            <dl className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-sm">
              <Detail label="Para">
                <span className="break-all">{row.to_email}</span>
                {row.disposable ? <span className="ml-2 text-xs text-destructive">e-mail temporário</span> : null}
              </Detail>
              <Detail label="Enviado em">{brasiliaDateTime(new Date(row.created_at))}</Detail>
              <Detail label="Resultado">
                {row.status === "failed" ? <span className="text-destructive">{EMAIL_STATUS_LABEL.failed}</span> : EMAIL_STATUS_LABEL.sent}
                {row.status === "sent" ? <span className="block text-xs text-muted-foreground">Aceito pelo servidor de e-mail. Entrega e leitura não são acompanhadas ainda.</span> : null}
                {row.error ? <span className="block break-words text-xs text-destructive">Motivo: {row.error}</span> : null}
              </Detail>
              <Detail label="Espaço">
                {row.organization_id ? (
                  <span className="flex flex-col gap-1">
                    <Link href={`/spaces/${row.organization_id}?tab=emails`} className="break-words underline underline-offset-2">
                      {spaceLabel(row.organization_name, row.organization_id)}
                    </Link>
                    {showSpace ? (
                      <Link href={`/emails?space=${row.organization_id}`} onClick={onClose} className="text-xs text-muted-foreground underline underline-offset-2">
                        Ver só os e-mails deste espaço
                      </Link>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Sem espaço (cadastro, nova senha ou convite do painel)</span>
                )}
              </Detail>
              <Detail label="Enviado por">{EMAIL_SOURCE_LABEL[row.source] ?? row.source}</Detail>
              {row.ses_message_id ? (
                <Detail label="Código do envio">
                  <CopyCode value={row.ses_message_id} label="Código" />
                </Detail>
              ) : null}
              <p className="text-xs text-muted-foreground">O texto do e-mail não fica guardado: ele pode ter dados pessoais.</p>
            </dl>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
