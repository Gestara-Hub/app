import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type {
  DocumentBlock,
  DocumentColumn,
  DocumentFieldsBlock,
  DocumentKpisBlock,
  DocumentModel,
  DocumentSignaturesBlock,
  DocumentTableBlock,
  DocumentTextBlock,
  DocumentTone,
} from "@gestarahub/contracts";
import { displayCell, kpiTone, visibleColumns } from "./format";

/**
 * Layout unico dos documentos em PDF (gerado no servidor com @react-pdf):
 * faixa com as cores da marca, cabecalho (logo, espaco, titulo e meta),
 * blocos do modelo e rodape fixo com a pagina. Fonte Helvetica embutida
 * (acentos do portugues inclusos). Trocar algo aqui muda todos os documentos.
 */

const COLOR = {
  text: "#18181b",
  muted: "#71717a",
  /** Subtitulo do documento: entre o texto e o cinza da area do espaco. */
  secondary: "#52525b",
  border: "#e4e4e7",
  soft: "#f4f4f5",
  softer: "#fafafa",
  positive: "#047857",
  negative: "#be123c",
};

/** Cores da marca (logo de 05/11/2026): laranja, azul, rosa, verde e roxo. */
const BRAND = ["#FB8402", "#13A8BC", "#D80176", "#02B28E", "#720DA7"];

const TONE_COLOR: Record<DocumentTone, string> = {
  default: COLOR.text,
  positive: COLOR.positive,
  negative: COLOR.negative,
  muted: COLOR.muted,
};

// Sem hifenizacao automatica: "VENCIMENTO" nao quebra em "VENCIMEN-TO".
Font.registerHyphenationCallback((word) => [word]);

const styles = StyleSheet.create({
  page: {
    paddingTop: 0,
    paddingBottom: 54,
    paddingHorizontal: 36,
    fontFamily: "Helvetica",
    fontSize: 9,
    color: COLOR.text,
    lineHeight: 1.35,
  },
  brandBar: { flexDirection: "row", height: 4, marginHorizontal: -36, marginBottom: 22 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 16 },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  logo: { height: 34, maxWidth: 62, objectFit: "contain" },
  // Timbrado (23/12/2026): o espaco e quem emite; o titulo do documento e o destaque.
  organization: { fontFamily: "Helvetica-Bold", fontSize: 13.5, lineHeight: 1.2 },
  details: { fontSize: 9, color: COLOR.muted, marginTop: 2 },
  meta: { gap: 2, flexShrink: 0, maxWidth: 240 },
  metaRow: { flexDirection: "row", fontSize: 8, lineHeight: 1.3 },
  metaLabel: { width: 64, textAlign: "right", color: COLOR.muted, marginRight: 6 },
  metaValue: { color: COLOR.text, maxWidth: 170 },
  divider: { height: 1, backgroundColor: COLOR.border, marginTop: 12, marginBottom: 18 },
  title: { fontFamily: "Helvetica-Bold", fontSize: 20, lineHeight: 1.2 },
  subtitle: { fontSize: 9.5, color: COLOR.secondary, marginTop: 4, lineHeight: 1.3 },
  block: { marginTop: 16 },
  blockTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    color: COLOR.muted,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  kpis: { flexDirection: "row", gap: 8 },
  kpi: { flex: 1, borderWidth: 1, borderColor: COLOR.border, borderRadius: 6, padding: 9 },
  kpiLabel: { fontSize: 7.5, color: COLOR.muted, textTransform: "uppercase", letterSpacing: 0.4 },
  kpiValue: { fontFamily: "Helvetica-Bold", fontSize: 13, marginTop: 3 },
  kpiSub: { fontSize: 7.5, color: COLOR.muted, marginTop: 2 },
  fields: { borderWidth: 1, borderColor: COLOR.border, borderRadius: 6 },
  field: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLOR.border,
  },
  fieldLast: { borderBottomWidth: 0 },
  fieldLabel: { color: COLOR.muted, flexShrink: 0 },
  fieldValue: { textAlign: "right", flexShrink: 1 },
  fieldStrong: { fontFamily: "Helvetica-Bold", fontSize: 11 },
  table: { borderWidth: 1, borderColor: COLOR.border, borderRadius: 6 },
  // Tabela em pecas que nao se partem: cada peca leva a sua parte da borda.
  tableSides: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: COLOR.border },
  tableTop: { borderTopWidth: 1, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  tableBottom: { borderBottomWidth: 1, borderBottomLeftRadius: 6, borderBottomRightRadius: 6 },
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: COLOR.border },
  rowLast: { borderBottomWidth: 0 },
  headRow: { backgroundColor: COLOR.soft },
  totalsRow: { backgroundColor: COLOR.softer },
  cell: { paddingVertical: 5, paddingHorizontal: 6 },
  // Lista com assinatura: linha mais alta para assinar e coluna separada.
  signingCell: { paddingVertical: 10 },
  signatureCell: { borderLeftWidth: 1, borderLeftColor: COLOR.border },
  headCell: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.5,
    color: COLOR.muted,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  boldCell: { fontFamily: "Helvetica-Bold" },
  numberCell: { width: 22, color: COLOR.muted, textAlign: "center" },
  empty: { padding: 14, textAlign: "center", color: COLOR.muted },
  text: { fontSize: 9 },
  signatures: { flexDirection: "row", gap: 24, marginTop: 36 },
  signature: { flex: 1, alignItems: "center" },
  signatureLine: { alignSelf: "stretch", height: 1, backgroundColor: COLOR.text, marginBottom: 4 },
  signatureLabel: { fontSize: 8, color: COLOR.muted, textAlign: "center" },
  footnote: { fontSize: 7.5, color: COLOR.muted, marginTop: 18 },
  footerMark: { width: 9, height: 9, marginRight: 4 },
  footer: {
    position: "absolute",
    left: 36,
    right: 36,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: COLOR.muted,
    borderTopWidth: 1,
    borderTopColor: COLOR.border,
    paddingTop: 6,
  },
});

/** Imagem como data URI (PNG ou JPG); sem logo do espaco, o cabecalho fica so com o nome. */
export interface DocumentLogo {
  src: string;
}

/** Estilo de uma linha da tabela (o mesmo tipo das entradas do StyleSheet). */
type Style = (typeof styles)[keyof typeof styles];

function alignOf(column: DocumentColumn): "left" | "center" | "right" {
  if (column.align) return column.align;
  return column.format === "money" || column.format === "integer" || column.format === "percent"
    ? "right"
    : "left";
}

function KpisBlock({ block }: { block: DocumentKpisBlock }) {
  return (
    <View style={styles.kpis} wrap={false}>
      {block.items.slice(0, 4).map((kpi) => (
        <View key={kpi.label} style={styles.kpi}>
          <Text style={styles.kpiLabel}>{kpi.label}</Text>
          <Text style={[styles.kpiValue, { color: TONE_COLOR[kpiTone(kpi)] }]}>
            {displayCell(kpi.value, kpi.format)}
          </Text>
          {kpi.sub ? <Text style={styles.kpiSub}>{kpi.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function FieldsBlock({ block }: { block: DocumentFieldsBlock }) {
  return (
    <View wrap={false}>
      {block.title ? <Text style={styles.blockTitle}>{block.title}</Text> : null}
      <View style={styles.fields}>
        {block.items.map((field, index) => (
          <View
            key={`${field.label}-${index}`}
            style={[styles.field, index === block.items.length - 1 ? styles.fieldLast : {}]}
          >
            <Text style={styles.fieldLabel}>{field.label}</Text>
            <Text
              style={[
                styles.fieldValue,
                field.strong ? styles.fieldStrong : {},
                { color: TONE_COLOR[field.tone ?? "default"] },
              ]}
            >
              {displayCell(field.value, field.format)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * Tabela que quebra de pagina sem deixar pedacos soltos (08/12/2026): o titulo
 * nao fica sozinho no fim da pagina, o cabecalho repete no topo de cada pagina
 * (23/12/2026) e o total nunca abre a pagina sozinho (vai com a ultima linha).
 * As linhas quebram uma a uma.
 */
function TableBlock({ block: original }: { block: DocumentTableBlock }) {
  const block = { ...original, columns: visibleColumns(original) };
  const lastIndex = block.rows.length - 1;
  const signing = block.columns.some((column) => column.key === "signature");
  const hasTotals = Boolean(block.totals) && block.rows.length > 0;

  const title = block.title ? <Text style={styles.blockTitle}>{block.title}</Text> : null;
  const head = (extra: Style[] = []) => (
    <View style={[styles.row, styles.headRow, ...extra]}>
      {block.numbered ? <Text style={[styles.cell, styles.headCell, styles.numberCell]}>#</Text> : null}
      {block.columns.map((column) => (
        <Text
          key={column.key}
          style={[
            styles.cell,
            styles.headCell,
            column.key === "signature" ? styles.signatureCell : {},
            { flex: column.width ?? 1, textAlign: alignOf(column) },
          ]}
        >
          {column.label}
        </Text>
      ))}
    </View>
  );
  const rowView = (index: number, extra: Style[] = []) => {
    const row = block.rows[index];
    return (
      <View key={index} style={[styles.row, index === lastIndex && !hasTotals ? styles.rowLast : {}, ...extra]}>
        {block.numbered ? (
          <Text style={[styles.cell, signing ? styles.signingCell : {}, styles.numberCell]}>{index + 1}</Text>
        ) : null}
        {block.columns.map((column) => (
          <Text
            key={column.key}
            style={[
              styles.cell,
              signing ? styles.signingCell : {},
              column.key === "signature" ? styles.signatureCell : {},
              {
                flex: column.width ?? 1,
                textAlign: alignOf(column),
                color: TONE_COLOR[row.tones?.[column.key] ?? "default"],
              },
            ]}
          >
            {column.key === "signature" ? " " : displayCell(row.cells[column.key], column.format)}
          </Text>
        ))}
      </View>
    );
  };
  const totals = (extra: Style[] = []) => (hasTotals ? (
    <View style={[styles.row, styles.rowLast, styles.totalsRow, ...extra]}>
      {block.numbered ? <Text style={[styles.cell, styles.numberCell]} /> : null}
      {block.columns.map((column) => (
        <Text
          key={column.key}
          style={[styles.cell, styles.boldCell, { flex: column.width ?? 1, textAlign: alignOf(column) }]}
        >
          {block.totals?.[column.key] === undefined ? "" : displayCell(block.totals[column.key], column.format)}
        </Text>
      ))}
    </View>
  ) : null);

  if (block.rows.length === 0) {
    return (
      <View wrap={false}>
        {title}
        <View style={styles.table}>
          {head()}
          <Text style={styles.empty}>{block.emptyText}</Text>
        </View>
      </View>
    );
  }

  // Inicio (titulo, cabecalho e 1a linha), meio e fim (ultima linha e total)
  // como pecas que nao se partem. Uma linha so: tudo numa peca.
  if (lastIndex === 0) {
    return (
      <View wrap={false}>
        {title}
        <View style={styles.table}>
          {head()}
          {rowView(0)}
          {totals()}
        </View>
      </View>
    );
  }
  // Cada peca leva a sua parte da borda da tabela, sem caixa por fora: uma
  // caixa dentro da peca que nao se parte confundia a quebra do react-pdf
  // (linhas sobrepostas e a tabela sumindo, 08/12/2026).
  // Cabecalho `fixed` (23/12/2026): repete no topo de cada pagina da tabela.
  // O titulo pede espaco para o cabecalho e a 1a linha (nao fica sozinho).
  const sides = [styles.tableSides];
  return (
    <View>
      {/* Peca vazia antes do inicio: com a peca que nao se parte como 1o filho,
          o react-pdf 4.9 nao a levava para a pagina seguinte e sobrepunha as
          linhas no rodape (08/12/2026). */}
      <View />
      {/* Pede espaco para o cabecalho e a 1a linha (sem titulo, vazio, so para isso). */}
      <View wrap={false} minPresenceAhead={60}>
        {title}
      </View>
      <View>
        <View fixed>
          {head([...sides, styles.tableTop])}
        </View>
        {block.rows.slice(0, lastIndex).map((_, index) => (
          <View key={index} wrap={false}>
            {rowView(index, sides)}
          </View>
        ))}
        <View wrap={false}>
          {rowView(lastIndex, hasTotals ? sides : [...sides, styles.tableBottom])}
          {totals([...sides, styles.tableBottom])}
        </View>
      </View>
    </View>
  );
}

function TextBlock({ block }: { block: DocumentTextBlock }) {
  return (
    <View wrap={false}>
      {block.title ? <Text style={styles.blockTitle}>{block.title}</Text> : null}
      <Text style={[styles.text, block.tone === "muted" ? { color: COLOR.muted } : {}]}>{block.text}</Text>
    </View>
  );
}

function SignaturesBlock({ block }: { block: DocumentSignaturesBlock }) {
  return (
    <View style={styles.signatures} wrap={false}>
      {block.lines.map((label) => (
        <View key={label} style={styles.signature}>
          <View style={styles.signatureLine} />
          <Text style={styles.signatureLabel}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

function Block({ block }: { block: DocumentBlock }) {
  switch (block.type) {
    case "kpis":
      return <KpisBlock block={block} />;
    case "fields":
      return <FieldsBlock block={block} />;
    case "table":
      return <TableBlock block={block} />;
    case "text":
      return <TextBlock block={block} />;
    case "signatures":
      return <SignaturesBlock block={block} />;
  }
}

/**
 * Rodape a 22 pt do fim da folha, medido do topo: com `bottom` o @react-pdf
 * 4.9 descarta o rodape fixo quando a pagina tem lineHeight (23/12/2026).
 * A4: 841,89 x 595,28 pt; 17 pt e a altura do rodape (borda, folga e texto).
 */
function footerTop(landscape?: boolean): number {
  return (landscape ? 595.28 : 841.89) - 22 - 17;
}

/**
 * `logo`: so a do espaco, no cabecalho. `mark`: o simbolo do GestaraHub, pequeno
 * no rodape de toda pagina (23/12/2026: a marca saiu do cabecalho).
 */
export function DocumentPdf({ model, logo, mark }: { model: DocumentModel; logo?: DocumentLogo | null; mark?: DocumentLogo | null }) {
  return (
    <Document title={model.title} author={model.header.organizationName} creator="GestaraHub" producer="GestaraHub">
      <Page size="A4" orientation={model.landscape ? "landscape" : "portrait"} style={styles.page}>
        <View style={styles.brandBar} fixed>
          {BRAND.map((color) => (
            <View key={color} style={{ flex: 1, backgroundColor: color }} />
          ))}
        </View>

        <View style={styles.header}>
          <View style={styles.headerLeft}>
            {logo ? (
              // eslint-disable-next-line jsx-a11y/alt-text -- Image do react-pdf nao tem alt.
              <Image style={styles.logo} src={logo.src} />
            ) : null}
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.organization}>{model.header.organizationName}</Text>
              {model.header.details ? <Text style={styles.details}>{model.header.details}</Text> : null}
            </View>
          </View>
          <View style={styles.meta}>
            {model.meta.map((meta) => (
              <View key={meta.label} style={styles.metaRow}>
                <Text style={styles.metaLabel}>{meta.label}</Text>
                <Text style={styles.metaValue}>{meta.value}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.divider} />

        <Text style={styles.title}>{model.title}</Text>
        {model.subtitle ? <Text style={styles.subtitle}>{model.subtitle}</Text> : null}

        {model.blocks.map((block, index) => (
          <View key={index} style={styles.block}>
            <Block block={block} />
          </View>
        ))}

        {model.footnote ? <Text style={styles.footnote}>{model.footnote}</Text> : null}

        <View style={[styles.footer, { top: footerTop(model.landscape) }]} fixed>
          {/* Imagem direto no rodape: dentro de outro View o @react-pdf 4.9 some com o texto. */}
          {mark ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- Image do react-pdf nao tem alt.
            <Image style={styles.footerMark} src={mark.src} />
          ) : null}
          <Text style={{ flexGrow: 1 }}>Emitido pelo GestaraHub</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
