import Link from "next/link";
import { emailKindLabel } from "@gestarahub/core/email-log";
import { ListRow } from "@/components/shared/list";
import { RelativeTime } from "@/components/shared/relative-time";
import { Badge } from "@/components/ui/badge";
import { EMAIL_STATUS_LABEL, type EmailLogRow } from "@/lib/email-filters";

/** Linhas do registro de envios: na tela "E-mails" (com o espaço) e na aba do espaço. */
export function EmailRows({ rows, showSpace = false }: { rows: EmailLogRow[]; showSpace?: boolean }) {
  return rows.map((row) => (
    <ListRow key={row.id}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 space-y-0.5">
          <p className="min-w-0 break-words font-medium">{row.subject}</p>
          <p className="min-w-0 break-words text-xs text-muted-foreground">
            {emailKindLabel(row.kind)} · <span className="break-all">{row.to_email}</span>
          </p>
          {showSpace && row.organization_id ? (
            <p className="min-w-0 break-words text-xs">
              <span className="text-muted-foreground">Espaço: </span>
              <Link href={`/spaces/${row.organization_id}?tab=emails`} className="underline underline-offset-2">
                {row.organization_name ?? "Ver espaço"}
              </Link>
            </p>
          ) : null}
          {row.error ? <p className="min-w-0 break-words text-xs text-destructive">Motivo: {row.error}</p> : null}
        </div>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant={row.status === "failed" ? "destructive" : "secondary"} className="font-normal">
            {EMAIL_STATUS_LABEL[row.status]}
          </Badge>
          <RelativeTime date={row.created_at} />
        </span>
      </div>
    </ListRow>
  ));
}
