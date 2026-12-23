import type {
  DocumentBlock,
  DocumentColumn,
  DocumentModel,
  DocumentTableBlock,
  DocumentTone,
} from "@gestarahub/contracts";
import Image from "next/image";
import markImage from "@/assets/mark-light.svg";
import { displayCell, kpiTone, visibleColumns } from "@/lib/documents/format";
import { DocumentSpaceLogo } from "./document-space-logo";
import { cn } from "@/lib/utils";

/**
 * Previa na tela do `DocumentModel`, no mesmo desenho do PDF gerado no
 * servidor (lib/documents/document-pdf): faixa da marca, cabecalho com logo e
 * meta, blocos e rodape. A logo vem de /api/documents/logo (a do espaco ou a
 * do GestaraHub).
 */

const TONE_CLASS: Record<DocumentTone, string> = {
  default: "text-foreground",
  positive: "text-emerald-700 dark:text-emerald-400",
  negative: "text-rose-700 dark:text-rose-400",
  muted: "text-muted-foreground",
};

function alignClass(column: DocumentColumn): string {
  const align =
    column.align ??
    (column.format === "money" || column.format === "integer" || column.format === "percent" ? "right" : "left");
  return align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left";
}

function TablePreview({ block: original }: { block: DocumentTableBlock }) {
  const block = { ...original, columns: visibleColumns(original) };
  return (
    <div className="space-y-2">
      {block.title ? <BlockTitle>{block.title}</BlockTitle> : null}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[560px] text-xs">
          <thead className="bg-muted/60 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            <tr className="border-b border-border">
              {block.numbered ? <th className="w-8 px-2 py-2 text-center">#</th> : null}
              {block.columns.map((column) => (
                <th
                  key={column.key}
                  className={cn("px-2.5 py-2", alignClass(column), column.key === "signature" && "border-l border-border")}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {block.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={block.columns.length + (block.numbered ? 1 : 0)}
                  className="px-3 py-8 text-center text-muted-foreground"
                >
                  {block.emptyText}
                </td>
              </tr>
            ) : (
              block.rows.map((row, index) => (
                <tr key={index}>
                  {block.numbered ? (
                    <td className="px-2 py-2 text-center text-muted-foreground">{index + 1}</td>
                  ) : null}
                  {block.columns.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        "px-2.5 py-2 break-words",
                        alignClass(column),
                        TONE_CLASS[row.tones?.[column.key] ?? "default"],
                        column.key === "signature" && "h-11 min-w-32 border-l border-border",
                      )}
                    >
                      {column.key === "signature" ? null : displayCell(row.cells[column.key], column.format)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {block.totals && block.rows.length > 0 ? (
            <tfoot className="border-t border-border bg-muted/30 font-semibold">
              <tr>
                {block.numbered ? <td /> : null}
                {block.columns.map((column) => (
                  <td key={column.key} className={cn("px-2.5 py-2", alignClass(column))}>
                    {block.totals?.[column.key] === undefined ? null : displayCell(block.totals[column.key], column.format)}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}

function BlockTitle({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{children}</p>;
}

function BlockPreview({ block }: { block: DocumentBlock }) {
  switch (block.type) {
    case "kpis":
      return (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {block.items.slice(0, 4).map((kpi) => (
            <div key={kpi.label} className="rounded-lg border border-border p-3">
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{kpi.label}</p>
              <p className={cn("mt-1 text-lg font-bold break-words", TONE_CLASS[kpiTone(kpi)])}>
                {displayCell(kpi.value, kpi.format)}
              </p>
              {kpi.sub ? <p className="mt-0.5 text-[11px] text-muted-foreground">{kpi.sub}</p> : null}
            </div>
          ))}
        </div>
      );
    case "fields":
      return (
        <div className="space-y-2">
          {block.title ? <BlockTitle>{block.title}</BlockTitle> : null}
          <dl className="divide-y divide-border rounded-lg border border-border text-sm">
            {block.items.map((field, index) => (
              <div key={`${field.label}-${index}`} className="flex items-baseline justify-between gap-4 px-3 py-2">
                <dt className="shrink-0 text-muted-foreground">{field.label}</dt>
                <dd
                  className={cn(
                    "min-w-0 break-words text-right",
                    field.strong ? "text-base font-bold" : "font-medium",
                    TONE_CLASS[field.tone ?? "default"],
                  )}
                >
                  {displayCell(field.value, field.format)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      );
    case "table":
      return <TablePreview block={block} />;
    case "text":
      return (
        <div className="space-y-1">
          {block.title ? <BlockTitle>{block.title}</BlockTitle> : null}
          <p className={cn("text-sm", block.tone === "muted" ? "text-muted-foreground" : "text-foreground")}>
            {block.text}
          </p>
        </div>
      );
    case "signatures":
      return (
        <div className="grid gap-8 pt-8 sm:grid-cols-2">
          {block.lines.map((label) => (
            <div key={label} className="text-center">
              <div className="h-px bg-foreground/70" />
              <p className="mt-1 text-xs text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
      );
  }
}

export function DocumentPreview({ model, className }: { model: DocumentModel; className?: string }) {
  return (
    <article
      className={cn(
        "mx-auto w-full max-w-4xl overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm",
        className,
      )}
    >
      <div className="flex h-1" aria-hidden>
        <span className="flex-1 bg-[#FB8402]" />
        <span className="flex-1 bg-[#13A8BC]" />
        <span className="flex-1 bg-[#D80176]" />
        <span className="flex-1 bg-[#02B28E]" />
        <span className="flex-1 bg-[#720DA7]" />
      </div>
      <div className="space-y-6 p-4 sm:p-8">
        {/* Timbrado (23/12/2026), como no PDF: o espaco e quem emite; o titulo do documento e o destaque. */}
        <header className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <DocumentSpaceLogo />
            <div className="min-w-0">
              <p className="text-base font-bold tracking-tight break-words sm:text-lg">{model.header.organizationName}</p>
              {model.header.details ? (
                <p className="text-xs text-muted-foreground break-words sm:text-sm">{model.header.details}</p>
              ) : null}
            </div>
          </div>
          <dl className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs sm:max-w-72">
            {model.meta.map((meta) => (
              <div key={meta.label} className="contents">
                <dt className="text-muted-foreground sm:text-right">{meta.label}</dt>
                <dd className="min-w-0 break-words text-foreground">{meta.value}</dd>
              </div>
            ))}
          </dl>
        </header>

        <div>
          <h2 className="text-2xl font-bold tracking-tight">{model.title}</h2>
          {model.subtitle ? <p className="mt-1 text-sm text-foreground/70">{model.subtitle}</p> : null}
        </div>

        {model.blocks.map((block, index) => (
          <BlockPreview key={index} block={block} />
        ))}

        {model.footnote ? <p className="text-xs text-muted-foreground">{model.footnote}</p> : null}

        {/* Rodape como no PDF: a marca do GestaraHub pequena (23/12/2026). */}
        <footer className="flex items-center gap-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
          <Image src={markImage} alt="" width={12} height={12} className="size-3 shrink-0" />
          Emitido pelo GestaraHub
        </footer>
      </div>
    </article>
  );
}
