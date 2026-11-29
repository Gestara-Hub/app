"use client";

import { FormProvider, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "@/lib/toast";
import { Award, Check, CircleHelp, FileText, GraduationCap, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { isSupabaseOrganization } from "@/lib/session";
import { logError } from "@/lib/log";
import { useCallback, useState, type ReactNode } from "react";
import type { CertificateBlock, CertificateKind, CertificateLogoSize, CertificatePart, CertificateQrSize, CertificateTemplate, Id } from "@gestarahub/contracts";
import type { FieldErrors } from "react-hook-form";
import { getErrorMessage } from "@gestarahub/core/api-error";
import {
  CERTIFICATE_ACCENT_COLORS,
  CERTIFICATE_BLOCKS,
  CERTIFICATE_INKS,
  CERTIFICATE_LOGO_SIZES,
  CERTIFICATE_QR_SIZES,
  CERTIFICATE_LAYOUTS,
  CERTIFICATE_LIMITS,
  CERTIFICATE_PARTS,
  CERTIFICATE_TEXT_POSITIONS,
  certificateTemplateFromPreset,
  certificateVariablesFor,
  defaultCertificateTemplate,
  defaultGraduationCertificateTemplate,
  validateCertificateTemplate,
  type CertificateVariableName,
} from "@gestarahub/core/certificate";
import { todayISO } from "@gestarahub/core/date";
import {
  FieldShell,
  FileDropField,
  InputText,
  SegmentedChoiceField,
  SwitchField,
  TokenTextArea,
} from "@/components/form";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { FeatureLocked } from "@/components/shared/feature-locked";
import { useConfirmAction } from "@/components/shared/confirm-action-dialog";
import { CERTIFICATE_ARTWORK_RULES, CERTIFICATE_LOGO_RULES, fileIssue, uploadedAttachments, uploadsSchema } from "@/lib/files";
import { focusFirstInvalid, handleFormApiError } from "@/lib/form-errors";
import { cn } from "@/lib/utils";
import { useCan, useCurrentUser, useHasFeature } from "@/features/auth";
import { useCategories } from "@/features/categories";
import { useCompletedEnrollments, usePreviewCourseCertificate } from "@/features/turmas";
import { useGraduations, usePreviewGraduationCertificate } from "@/features/clients";
import { PageTabs } from "@/components/shared/page-tabs";
import { openHelp } from "@/features/support";
import { SettingsSaveBar, useOrganization, useUnit } from "@/features/settings";
import { useReportDirty } from "@/lib/unsaved-changes";
import {
  ACCENT_COLORS,
  CERTIFICATE_KIND_OPTIONS,
  INK_OPTIONS,
  LAYOUT_OPTIONS,
  PART_LABELS,
  TEXT_POSITION_OPTIONS,
  sampleCertificate,
  sampleGraduationCertificate,
  variableLabel,
} from "../certificate-meta";
import { matchingCertificatePreset, type CertificatePresetOption } from "../certificate-presets";
import {
  useCertificateTemplate,
  useLocalFileUrl,
  useModalitiesWithOwnTemplate,
  useRemoveModalityTemplate,
  useSaveCertificateTemplate,
  useStoredFileUrl,
} from "../hooks/use-certificate-template";
import { CertificatePresetGallery } from "./certificate-preset-gallery";
import { CertificateSheet } from "./certificate-sheet";

/** Texto do upsell (uma linha, como os outros recursos do Pro). */
export const CERTIFICATE_TEMPLATE_LOCKED_HINT = "Modelo de certificado no Plano Profissional.";

const BODY_ID = "certificate-body";

/**
 * Quem assina (31/10/2026): escolha em vez de digitar {professor} ou {empresa}.
 * O modelo continua guardando o nome com a variavel; "Outro nome" e texto livre.
 */
type Signer = "teacher" | "space" | "custom";
const SIGNER_NAMES: Record<Exclude<Signer, "custom">, string> = {
  teacher: "{professor}",
  space: "{empresa}",
};
const signerOptions = (kind: CertificateKind): { value: Signer; label: string }[] => [
  { value: "teacher", label: kind === "graduation" ? "Examinador ou professor" : "Professor da turma" },
  { value: "space", label: "Nome do espaço" },
  { value: "custom", label: "Outro nome" },
];

function signerOf(name: string): Signer {
  const trimmed = name.trim();
  if (trimmed === SIGNER_NAMES.teacher) return "teacher";
  if (trimmed === SIGNER_NAMES.space) return "space";
  return "custom";
}

const schemaFor = (kind: CertificateKind) => z
  .object({
    layout: z.enum(CERTIFICATE_LAYOUTS),
    accentColor: z.enum(CERTIFICATE_ACCENT_COLORS),
    title: z.string(),
    body: z.string(),
    signatures: z.array(z.object({ name: z.string(), role: z.string() })),
    showAttendance: z.boolean(),
    /** A logo salva continua (o usuario nao clicou em "Remover"). */
    keepLogo: z.boolean(),
    logo: uploadsSchema(CERTIFICATE_LOGO_RULES),
    /** "Minha arte": a arte salva continua; `artwork` e o arquivo novo. */
    keepArtwork: z.boolean(),
    artwork: uploadsSchema(CERTIFICATE_ARTWORK_RULES),
    textPosition: z.enum(CERTIFICATE_TEXT_POSITIONS),
    ink: z.enum(CERTIFICATE_INKS),
    hidden: z.array(z.enum(CERTIFICATE_PARTS)),
    /** Blocos arrastados na arte (% da folha); ausente = lugar padrao. */
    positions: z.object({
      logo: z.object({ x: z.number(), y: z.number() }).optional(),
      text: z.object({ x: z.number(), y: z.number() }).optional(),
      signatures: z.object({ x: z.number(), y: z.number() }).optional(),
      verification: z.object({ x: z.number(), y: z.number() }).optional(),
    }),
    logoSize: z.enum(CERTIFICATE_LOGO_SIZES),
    qrSize: z.enum(CERTIFICATE_QR_SIZES),
  })
  // Mesmas regras do servico (titulo, texto, assinaturas, variaveis e arte), numa fonte so.
  .superRefine((values, ctx) => {
    const hasArtwork = values.keepArtwork || values.artwork.length > 0;
    const issues = validateCertificateTemplate(
      {
        ...values,
        artwork: artworkOf(values, hasArtwork ? "pending" : ""),
      },
      kind,
    );
    for (const issue of issues) {
      // Os ajustes da arte sao campos soltos no formulario (`artwork.hidden` -> `hidden`);
      // "artwork" sozinho e o campo do arquivo.
      const field = issue.field.startsWith("artwork.") ? issue.field.slice("artwork.".length) : issue.field;
      ctx.addIssue({
        code: "custom",
        path: field.split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part)),
        message: issue.message,
      });
    }
  });
type Values = z.infer<ReturnType<typeof schemaFor>>;

function toValues(template: CertificateTemplate): Values {
  return {
    layout: template.layout,
    accentColor: template.accentColor,
    title: template.title,
    body: template.body,
    signatures: template.signatures.map((s) => ({ ...s })),
    showAttendance: template.showAttendance,
    keepLogo: Boolean(template.logoFileId),
    logo: [],
    keepArtwork: Boolean(template.artwork?.fileId),
    artwork: [],
    textPosition: template.artwork?.textPosition ?? "center",
    ink: template.artwork?.ink ?? "dark",
    hidden: template.artwork?.hidden ?? [],
    positions: {
      logo: template.artwork?.logo,
      text: template.artwork?.text,
      signatures: template.artwork?.signatures,
      verification: template.artwork?.verification,
    },
    logoSize: template.artwork?.logoSize ?? "medium",
    qrSize: template.artwork?.qrSize ?? "normal",
  };
}

/** Os ajustes da arte, como a folha e o servico esperam. */
function artworkOf(values: Pick<Values, "textPosition" | "ink" | "hidden" | "positions" | "logoSize" | "qrSize">, fileId = "") {
  const positions = Object.fromEntries(CERTIFICATE_BLOCKS.filter((b) => values.positions[b]).map((b) => [b, values.positions[b]]));
  return {
    fileId,
    textPosition: values.textPosition,
    ink: values.ink,
    hidden: values.hidden,
    ...positions,
    logoSize: values.logoSize,
    qrSize: values.qrSize,
  };
}

const BLOCK_LABELS: Record<CertificateBlock, string> = {
  logo: "Logo",
  text: "Texto",
  signatures: "Assinaturas",
  verification: "QR Code e código",
};
const LOGO_SIZE_OPTIONS: { value: CertificateLogoSize; label: string }[] = [
  { value: "small", label: "Pequena" },
  { value: "medium", label: "Média" },
  { value: "large", label: "Grande" },
];
const QR_SIZE_OPTIONS: { value: CertificateQrSize; label: string }[] = [
  { value: "small", label: "Pequeno" },
  { value: "normal", label: "Normal" },
];

const SPACE = "space";
const SAMPLE = "sample";

/**
 * Certificados (Plano Profissional): o modelo do certificado de conclusao do
 * espaco, ou o de uma modalidade ("Vale para", 31/10/2026), com previa ao vivo.
 * Sem o recurso mostra o upsell.
 */
export function CertificateTemplateCard({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const hasFeature = useHasFeature();
  const can = useCan();
  // Curso ou graduacao (doc 21 §1.6): cada tipo tem modelo, "Vale para" e modelos prontos proprios.
  const [kind, setKind] = useState<CertificateKind>("course");
  const [modalityId, setModalityId] = useState<Id | undefined>(undefined);
  const query = useCertificateTemplate(modalityId, kind);
  const modalities = useCategories({ status: "active" });
  const own = useModalitiesWithOwnTemplate(kind);
  const removeOwn = useRemoveModalityTemplate(kind);
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  // Trocar de modalidade com alteracao nao salva pergunta antes (o formulario recomeca).
  // Memorizado: o formulario reage a troca do callback (uma funcao nova a cada
  // desenho virava um laco de renderizacao).
  const [dirty, setDirty] = useState(false);
  const reportDirty = useCallback(
    (next: boolean) => {
      setDirty(next);
      onDirtyChange?.(next);
    },
    [onDirtyChange],
  );

  async function changeScope(value: string) {
    const next = value === SPACE ? undefined : value;
    if (next === modalityId) return;
    if (dirty) {
      const ok = await confirm({
        title: "Alterações não salvas",
        description: "Trocar de modelo descarta o que você mudou aqui.",
        confirmLabel: "Trocar mesmo assim",
        cancelLabel: "Continuar editando",
        highlightAction: "cancel",
      });
      if (!ok) return;
    }
    setModalityId(next);
  }

  async function changeKind(next: CertificateKind) {
    if (next === kind) return;
    if (dirty) {
      const ok = await confirm({
        title: "Alterações não salvas",
        description: "Trocar o tipo de certificado descarta o que você mudou aqui.",
        confirmLabel: "Trocar mesmo assim",
        cancelLabel: "Continuar editando",
        highlightAction: "cancel",
      });
      if (!ok) return;
    }
    setKind(next);
  }

  async function backToSpaceTemplate() {
    if (!modalityId) return;
    const name = modalities.data?.find((c) => c.id === modalityId)?.name ?? "a modalidade";
    const ok = await confirm({
      title: "Usar o modelo do espaço?",
      description: `${name} deixa de ter modelo próprio; os cursos dela saem com o modelo do espaço.`,
      confirmLabel: "Usar o do espaço",
      cancelLabel: "Cancelar",
    });
    if (!ok) return;
    removeOwn.mutate(modalityId, {
      onSuccess: () => toast.success(`${name} voltou ao modelo do espaço.`),
      onError: (error) => toast.error(getErrorMessage(error, "Não foi possível voltar ao modelo do espaço.")),
    });
  }

  const ownIds = new Set(own.data ?? []);
  const kindTabs = (
    <PageTabs
      tabs={CERTIFICATE_KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label, icon: o.value === "graduation" ? GraduationCap : Award }))}
      value={kind}
      onChange={(value) => void changeKind(value)}
      label="Tipo de certificado"
      idPrefix="certificate-kind"
    />
  );
  const scopePicker = (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-56 space-y-1.5">
        <Label htmlFor="certificate-scope">Vale para</Label>
        <Select value={modalityId ?? SPACE} onValueChange={(value) => void changeScope(value)}>
          <SelectTrigger id="certificate-scope" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SPACE}>Todo o espaço</SelectItem>
            {(modalities.data ?? []).map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {ownIds.has(c.id) ? `${c.name} · modelo próprio` : c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {modalityId ? (
        ownIds.has(modalityId) ? (
          <button
            type="button"
            disabled={removeOwn.isPending}
            onClick={() => void backToSpaceTemplate()}
            className="inline-flex cursor-pointer items-center gap-1 pb-2.5 text-xs font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RotateCcw className="size-3" aria-hidden />
            Usar o modelo do espaço
          </button>
        ) : (
          <p className="pb-2.5 text-xs text-muted-foreground">Usa o modelo do espaço. Mude algo e salve para ter o próprio.</p>
        )
      ) : null}
      {/* Travou em algum ajuste: a ajuda abre nos artigos desta tela, com "Me mostre na tela". */}
      <Button type="button" variant="ghost" className="ml-auto gap-1.5" onClick={() => openHelp()}>
        <CircleHelp className="size-4" aria-hidden />
        Como funciona?
      </Button>
    </div>
  );

  if (!hasFeature("certificates")) {
    return (
      <FeatureLocked
        title="Modelo de certificado"
        description={CERTIFICATE_TEMPLATE_LOCKED_HINT}
        icon={<Award className="size-7" aria-hidden />}
        canManagePlan={can("subscription:manage")}
      />
    );
  }

  if (query.isPending) {
    // Mesma forma da tela carregada: "Vale para", coluna estreita de cartoes e a previa grande.
    return (
      <div className="space-y-4" aria-busy>
        {kindTabs}
        <div className="space-y-1.5">
          <p className="text-sm font-medium leading-none">Vale para</p>
          <Skeleton className="h-9 w-56 rounded-md" />
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Skeleton className="h-[26rem] w-full rounded-xl" />
            <Skeleton className="h-56 w-full rounded-xl" />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">Prévia</p>
              <Skeleton className="h-9 w-32 rounded-md" />
            </div>
            <Skeleton className="aspect-[297/210] w-full rounded-md" />
          </div>
        </div>
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 py-6">
          <p className="text-sm text-muted-foreground">Não foi possível carregar o modelo.</p>
          <Button type="button" variant="outline" onClick={() => void query.refetch()}>
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {kindTabs}
      {scopePicker}
      {confirmDialog}
      <CertificateTemplateForm
        key={`${kind}:${modalityId ?? SPACE}:${query.data.updatedAt ?? "default"}:${ownIds.has(modalityId ?? "") ? "own" : "space"}`}
        kind={kind}
        template={query.data}
        modalityId={modalityId}
        onDirtyChange={reportDirty}
      />
    </div>
  );
}

/** Variaveis do texto do tipo, para o campo destacar e sugerir ao digitar "{". */
const variableTokens = (kind: CertificateKind) => certificateVariablesFor(kind).map((key) => ({ key, label: variableLabel(key, kind) }));

/** Bloco do editor: cartao que abre e fecha pelo titulo (os ajustes ficam recolhidos). */
function EditorBlock({ value, title, hint, children }: { value: string; title: string; hint: string; children: ReactNode }) {
  return (
    <Card className="gap-0 py-0">
      <AccordionItem value={value} className="border-b-0">
        <AccordionTrigger headingLevel={2} className="px-6 py-4 hover:no-underline">
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-base leading-none font-semibold">{title}</span>
            <span className="text-xs font-normal text-muted-foreground">{hint}</span>
          </span>
        </AccordionTrigger>
        <AccordionContent className="space-y-4 px-6 pb-6">{children}</AccordionContent>
      </AccordionItem>
    </Card>
  );
}

function AccentColorPicker({
  value,
  onChange,
  disabled,
}: {
  value: Values["accentColor"];
  onChange: (value: Values["accentColor"]) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Cor" className="flex flex-wrap gap-2">
      {CERTIFICATE_ACCENT_COLORS.map((key) => {
        const selected = key === value;
        const { label, hex } = ACCENT_COLORS[key];
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            title={label}
            disabled={disabled}
            onClick={() => onChange(key)}
            className={cn(
              "flex size-9 cursor-pointer items-center justify-center rounded-full border-2 border-background ring-1 ring-border transition-shadow",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected && "ring-2 ring-foreground",
            )}
            style={{ backgroundColor: hex }}
          >
            {selected ? <Check className="size-4 text-white" aria-hidden /> : null}
          </button>
        );
      })}
    </div>
  );
}

function CertificateTemplateForm({
  kind,
  template,
  modalityId,
  onDirtyChange,
}: {
  /** Curso ou graduacao: muda variaveis, dados de exemplo e modelos prontos. */
  kind: CertificateKind;
  template: CertificateTemplate;
  /** Modelo so desta modalidade; sem ele, o do espaco. */
  modalityId?: Id;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const graduation = kind === "graduation";
  const save = useSaveCertificateTemplate();
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const { data: organization } = useOrganization();
  const { data: unit } = useUnit();
  // "Ver em PDF": so na conta real (o PDF sai do servidor); na demonstracao fica a previa da tela.
  const serverDocuments = isSupabaseOrganization(useCurrentUser().organizationId);
  const [previewing, setPreviewing] = useState(false);
  const [schema] = useState(() => schemaFor(kind));
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: toValues(template),
  });
  const signatures = useFieldArray({ control: form.control, name: "signatures" });
  const dirty = form.formState.isDirty;
  useReportDirty(dirty, onDirtyChange);
  const pending = save.isPending;
  // Blocos recolhidos (31/10/2026): quem nunca salvou comeca pela galeria; os
  // ajustes abrem ao clicar, ou sozinhos quando tem erro ao salvar.
  const neverSaved = !template.updatedAt;
  const [openBlocks, setOpenBlocks] = useState<string[]>(neverSaved ? ["presets"] : []);
  const openErrorBlocks = (errors: FieldErrors<Values>) => {
    const blocks: string[] = [];
    if (errors.layout || errors.accentColor || errors.logo) blocks.push("appearance");
    if (errors.title || errors.body) blocks.push("text");
    if (errors.signatures) blocks.push("signatures");
    if (blocks.length > 0) setOpenBlocks((prev) => Array.from(new Set([...prev, ...blocks])));
  };
  // A palavra do espaco para quem da aula vem da assinatura do professor no modelo.
  const teacherTitle = template.signatures.find((s) => s.name.trim() === SIGNER_NAMES.teacher)?.role || "Instrutor";

  const values = useWatch({ control: form.control }) as Values;
  const newLogo = values.logo?.[0]?.file;
  const newLogoOk = newLogo && !fileIssue(newLogo, CERTIFICATE_LOGO_RULES) ? newLogo : undefined;
  const newLogoUrl = useLocalFileUrl(newLogoOk);
  const savedLogoUrl = useStoredFileUrl(template.logoFileId);
  const logoUrl = newLogoUrl ?? (values.keepLogo ? savedLogoUrl : null);
  const isCustom = values.layout === "custom";
  const newArtwork = values.artwork?.[0]?.file;
  const newArtworkOk = newArtwork && !fileIssue(newArtwork, CERTIFICATE_ARTWORK_RULES) ? newArtwork : undefined;
  const newArtworkUrl = useLocalFileUrl(newArtworkOk);
  const savedArtworkUrl = useStoredFileUrl(template.artwork?.fileId);
  const artworkUrl = newArtworkUrl ?? (values.keepArtwork ? savedArtworkUrl : null);
  const hidden = values.hidden ?? [];
  const togglePart = (part: CertificatePart, shown: boolean) =>
    form.setValue("hidden", shown ? hidden.filter((p) => p !== part) : [...hidden, part], {
      shouldDirty: true,
      shouldValidate: form.formState.isSubmitted,
    });

  const address = unit?.address;
  // "Previa com": dados de exemplo ou um aluno de verdade (matricula concluida no curso; graduacao registrada na graduacao).
  const [previewId, setPreviewId] = useState<string | undefined>(undefined);
  const completed = useCompletedEnrollments(!graduation);
  const graduations = useGraduations(graduation);
  const previewGraduation = graduation ? graduations.data?.find((g) => g.promotionId === previewId) : undefined;
  const realPreview = usePreviewCourseCertificate(graduation ? undefined : previewId);
  const realGraduationPreview = usePreviewGraduationCertificate(previewGraduation?.studentId, previewGraduation?.promotionId);
  const sampleInput = { organizationName: organization?.name, city: typeof address === "object" ? address?.city : undefined, today: todayISO() };
  const realData = graduation ? realGraduationPreview.data : realPreview.data;
  const sample = (previewId ? realData : undefined) ?? (graduation ? sampleGraduationCertificate(sampleInput) : sampleCertificate(sampleInput));
  const previewOptions: { value: string; label: string }[] = graduation
    ? (graduations.data ?? []).map((g) => ({ value: g.promotionId, label: `${g.studentName} · ${g.levelName}` }))
    : (completed.data ?? []).map((o) => ({ value: o.enrollmentId, label: `${o.studentName} · ${o.courseName}` }));

  const selectedPreset = matchingCertificatePreset(values, kind)?.id;
  /** Galeria: preenche layout, cor, titulo, texto e cargos; logo e arte ficam. */
  function applyPreset(option: CertificatePresetOption) {
    const next = certificateTemplateFromPreset(option.preset, teacherTitle);
    const opts = { shouldDirty: true, shouldValidate: form.formState.isSubmitted };
    form.setValue("layout", next.layout, opts);
    form.setValue("accentColor", next.accentColor, opts);
    form.setValue("title", next.title, opts);
    form.setValue("body", next.body, opts);
    form.setValue("showAttendance", next.showAttendance, opts);
    signatures.replace(next.signatures.map((s) => ({ ...s })));
  }

  // Insere a variavel onde esta o cursor do texto (ou no fim).
  function insertVariable(variable: CertificateVariableName) {
    const token = `{${variable}}`;
    const el = document.getElementById(BODY_ID) as HTMLTextAreaElement | null;
    const body = form.getValues("body");
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${token}${body.slice(end)}`;
    form.setValue("body", next, {
      shouldDirty: true,
      shouldValidate: form.formState.isSubmitted,
    });
    requestAnimationFrame(() => {
      // Digitou antes deste quadro: o cursor ja e o da pessoa.
      if (!el || el.value !== next) return;
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const saved = await save.mutateAsync({
        template: {
          layout: v.layout,
          accentColor: v.accentColor,
          title: v.title,
          body: v.body,
          signatures: v.signatures,
          showAttendance: v.showAttendance,
          ...(v.layout === "custom" ? { artwork: artworkOf(v, v.keepArtwork ? template.artwork?.fileId : "") } : {}),
        },
        keepLogoFileId: v.keepLogo ? template.logoFileId : undefined,
        newLogo: uploadedAttachments(v.logo)[0],
        newArtwork: v.layout === "custom" ? uploadedAttachments(v.artwork)[0] : undefined,
        modalityId,
        kind,
      });
      toast.success("Modelo de certificado salvo.");
      form.reset(toValues(saved));
    } catch (error) {
      handleFormApiError(error, form, "Não foi possível salvar o modelo.");
    }
  }, openErrorBlocks);

  // Volta o titulo e o texto padrao da area no rascunho; quem grava e o "Salvar" da barra.
  const areaDefault = graduation
    ? defaultGraduationCertificateTemplate(teacherTitle, organization?.classSegment)
    : defaultCertificateTemplate(teacherTitle, organization?.classSegment);
  async function restoreDefaultText() {
    const ok = await confirm({
      title: "Voltar ao texto padrão?",
      description: "O título e o texto do certificado voltam ao padrão. Salve para valer.",
      confirmLabel: "Voltar ao padrão",
      cancelLabel: "Cancelar",
    });
    if (!ok) return;
    form.setValue("title", areaDefault.title, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
    form.setValue("body", areaDefault.body, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
  }

  const textIsDefault = values.title === areaDefault.title && values.body === areaDefault.body;

  /** PDF da previa com o modelo como esta agora (sem salvar); logo e arte so as ja salvas. */
  async function previewPdf() {
    const ok = await form.trigger(undefined, { shouldFocus: true });
    if (!ok) {
      openErrorBlocks(form.formState.errors);
      // Campo dentro de um bloco que estava fechado so aparece depois de abrir.
      focusFirstInvalid();
      toast.error("Revise os campos destacados.");
      return;
    }
    const v = form.getValues();
    setPreviewing(true);
    try {
      const res = await fetch("/api/documents/certificates/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          ...(graduation
            ? { studentId: previewGraduation?.studentId, promotionId: previewGraduation?.promotionId }
            : { enrollmentId: previewId }),
          template: {
            layout: v.layout,
            accentColor: v.accentColor,
            title: v.title,
            body: v.body,
            signatures: v.signatures,
            showAttendance: v.showAttendance,
            ...(v.keepLogo && template.logoFileId ? { logoFileId: template.logoFileId } : {}),
            ...(v.layout === "custom" ? { artwork: artworkOf(v, v.keepArtwork ? template.artwork?.fileId : "") } : {}),
          },
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        toast.error(data?.message ?? "Não foi possível gerar o PDF.");
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      window.open(url, "_blank", "noopener");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      if ((v.logo[0] && !v.keepLogo) || (v.layout === "custom" && v.artwork[0])) {
        toast.info("Logo ou arte nova aparecem no PDF depois de salvar.");
      }
    } catch (error) {
      logError("[certificate] Erro ao gerar a prévia em PDF:", error);
      toast.error("Não foi possível gerar o PDF.");
    } finally {
      setPreviewing(false);
    }
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {/* Campos numa coluna estreita; a previa fica com o resto da tela (pedido de 31/10/2026). */}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          <Accordion type="multiple" value={openBlocks} onValueChange={setOpenBlocks} className="space-y-4">
            <EditorBlock
              value="presets"
              title={neverSaved ? "Comece por um modelo" : "Modelos prontos"}
              hint="Um clique preenche tudo; ajuste depois."
            >
              <CertificatePresetGallery
                sample={sample}
                kind={kind}
                segment={organization?.classSegment}
                teacherTitle={teacherTitle}
                logoUrl={logoUrl}
                selectedId={selectedPreset}
                disabled={pending}
                onPick={applyPreset}
              />
            </EditorBlock>

            <EditorBlock value="appearance" title="Aparência" hint="Layout, logo e cor.">
                <div className="space-y-1.5">
                  <Label className="text-sm">Layout</Label>
                  {/* Cartoes 2x2: na coluna estreita do editor, 4 opcoes lado a lado ficavam espremidas. */}
                  <SegmentedChoiceField<Values>
                    name="layout"
                    options={LAYOUT_OPTIONS}
                    ariaLabel="Layout"
                    variant="cards"
                    disabled={pending}
                  />
                </div>
                {/* A logo perto do layout (antes ficava num cartao no fim da coluna). */}
                <div className="space-y-1.5">
                  <Label className="text-sm">Logo</Label>

                {values.keepLogo && template.logoFileId ? (
                  <div className="flex items-center gap-3 rounded-lg border px-3 py-2">
                    {savedLogoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- object URL local, sem otimizacao do Next
                      <img src={savedLogoUrl} alt="" className="size-10 shrink-0 rounded-md border bg-white object-contain" />
                    ) : (
                      <Skeleton className="size-10 shrink-0 rounded-md" />
                    )}
                    <p className="flex-1 text-sm text-foreground">Logo atual</p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remover logo"
                      title="Remover logo"
                      disabled={pending}
                      onClick={() => form.setValue("keepLogo", false, { shouldDirty: true })}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ) : (
                  <FileDropField<Values>
                    name="logo"
                    multiple={false}
                    disabled={pending}
                    {...CERTIFICATE_LOGO_RULES}
                  />
                )}
                </div>
                {!isCustom ? (
                  <div className="space-y-1.5">
                    <Label className="text-sm">Cor</Label>
                    <AccentColorPicker
                      value={values.accentColor}
                      onChange={(next) => form.setValue("accentColor", next, { shouldDirty: true })}
                      disabled={pending}
                    />
                  </div>
                ) : null}
            </EditorBlock>

            {isCustom ? (
              <Card>
                <CardHeader>
                  <CardTitle>Arte de fundo</CardTitle>
                  <CardDescription>Sua imagem cobre a folha; o texto do modelo fica por cima.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {values.keepArtwork && template.artwork?.fileId ? (
                    <div className="flex items-center gap-3 rounded-lg border px-3 py-2">
                      {savedArtworkUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- object URL local, sem otimizacao do Next
                        <img src={savedArtworkUrl} alt="" className="h-10 w-14 shrink-0 rounded-md border bg-white object-cover" />
                      ) : (
                        <Skeleton className="h-10 w-14 shrink-0 rounded-md" />
                      )}
                      <p className="flex-1 text-sm text-foreground">Arte atual</p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remover arte"
                        title="Remover arte"
                        disabled={pending}
                        onClick={() => form.setValue("keepArtwork", false, { shouldDirty: true })}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <FileDropField<Values>
                        name="artwork"
                        label="Imagem"
                        required
                        multiple={false}
                        disabled={pending}
                        {...CERTIFICATE_ARTWORK_RULES}
                      />
                      <p className="text-xs text-muted-foreground">Folha deitada (A4). A imagem é esticada para cobrir a folha.</p>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label className="text-sm">Posição do texto</Label>
                    <SegmentedChoiceField<Values>
                      name="textPosition"
                      options={TEXT_POSITION_OPTIONS}
                      ariaLabel="Posição do texto"
                      disabled={pending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-sm">Cor do texto</Label>
                    <SegmentedChoiceField<Values> name="ink" options={INK_OPTIONS} ariaLabel="Cor do texto" disabled={pending} />
                  </div>
                  <FieldShell
                    id="artwork-parts"
                    invalid={Boolean(form.formState.errors.hidden?.message)}
                    className="space-y-2"
                  >
                    <Label className="text-sm">Partes que aparecem</Label>
                    <p className="text-xs text-muted-foreground">Desligue o que a sua arte já traz impresso.</p>
                    <ul className="divide-y rounded-lg border">
                      {CERTIFICATE_PARTS.map((part) => {
                        const shown = !hidden.includes(part);
                        return (
                          <li key={part} className="flex items-center justify-between gap-3 px-3 py-2">
                            <Label htmlFor={`artwork-part-${part}`} className="text-sm font-normal">
                              {PART_LABELS[part]}
                            </Label>
                            <Switch
                              id={`artwork-part-${part}`}
                              checked={shown}
                              disabled={pending}
                              aria-invalid={form.formState.errors.hidden?.message ? true : undefined}
                              aria-describedby={form.formState.errors.hidden?.message ? "artwork-parts-error" : undefined}
                              onCheckedChange={(next) => togglePart(part, next)}
                            />
                          </li>
                        );
                      })}
                    </ul>
                    {form.formState.errors.hidden?.message ? (
                      <p id="artwork-parts-error" role="alert" className="text-xs text-destructive">
                        {String(form.formState.errors.hidden.message)}
                      </p>
                    ) : null}
                  </FieldShell>
                  <div className="space-y-2">
                    <Label className="text-sm">Blocos</Label>
                    <p className="text-xs text-muted-foreground">Na prévia, arraste cada bloco para onde a arte deixa espaço.</p>
                    <ul className="divide-y rounded-lg border">
                      {CERTIFICATE_BLOCKS.map((block) => {
                        const moved = Boolean(values.positions?.[block]);
                        return (
                          <li key={block} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                            <span className="text-sm">{BLOCK_LABELS[block]}</span>
                            <span className="flex items-center gap-3">
                              {block === "logo" ? (
                                <Select value={values.logoSize} disabled={pending} onValueChange={(v) => form.setValue("logoSize", v as CertificateLogoSize, { shouldDirty: true })}>
                                  <SelectTrigger aria-label="Tamanho da logo" className="h-8 w-28 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {LOGO_SIZE_OPTIONS.map((o) => (
                                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : null}
                              {block === "verification" ? (
                                <Select value={values.qrSize} disabled={pending} onValueChange={(v) => form.setValue("qrSize", v as CertificateQrSize, { shouldDirty: true })}>
                                  <SelectTrigger aria-label="Tamanho do QR Code" className="h-8 w-28 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {QR_SIZE_OPTIONS.map((o) => (
                                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : null}
                              {moved ? (
                                <button
                                  type="button"
                                  disabled={pending}
                                  onClick={() => form.setValue("positions", { ...values.positions, [block]: undefined }, { shouldDirty: true })}
                                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  <RotateCcw className="size-3" aria-hidden />
                                  Voltar ao lugar
                                </button>
                              ) : (
                                <span className="text-xs text-muted-foreground">No lugar padrão</span>
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            <EditorBlock value="text" title="Texto" hint="A frase do certificado, com os dados do aluno.">
                {!textIsDefault ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void restoreDefaultText()}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <RotateCcw className="size-3" aria-hidden />
                    Voltar ao texto padrão
                  </button>
                ) : null}
                <InputText<Values>
                  name="title"
                  label="Título"
                  required
                  placeholder="Informe o título"
                  disabled={pending}
                />
                <div className="space-y-1.5">
                  <TokenTextArea<Values>
                    id={BODY_ID}
                    name="body"
                    label="Texto"
                    required
                    rows={5}
                    placeholder="Escreva o texto do certificado"
                    hint={`Digite { para escolher um dado do aluno. Trecho sem informação sai do texto. Até ${CERTIFICATE_LIMITS.body} caracteres.`}
                    disabled={pending}
                    tokens={variableTokens(kind)}
                  />
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Inserir no texto</p>
                    <div className="flex flex-wrap gap-1" aria-label="Inserir no texto">
                      {certificateVariablesFor(kind).map((variable) => (
                        <button
                          key={variable}
                          type="button"
                          disabled={pending}
                          onClick={() => insertVariable(variable)}
                          className="inline-flex cursor-pointer items-center gap-0.5 rounded-md border bg-muted/60 px-2 py-1 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <Plus className="size-3" aria-hidden />
                          {variableLabel(variable, kind)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {!graduation ? (
                  <SwitchField<Values>
                    name="showAttendance"
                    label="Mostrar frequência"
                    hint="Inclui a frequência no texto."
                    disabled={pending}
                  />
                ) : null}
            </EditorBlock>

            <EditorBlock value="signatures" title="Assinaturas" hint="Quem assina e com qual cargo.">
                <p className="text-xs text-muted-foreground">
                  {graduation
                    ? "O examinador da graduação (ou o professor da turma) e o nome do espaço saem de cada registro."
                    : "O professor da turma e o nome do espaço saem de cada curso."}
                </p>
                {signatures.fields.map((field, index) => {
                  const signer = signerOf(values.signatures?.[index]?.name ?? "");
                  return (
                  <div key={field.id} className="flex items-start gap-2">
                    {/* "Quem assina" na linha toda: na coluna estreita do editor o nome cortava. */}
                    <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor={`signature-${index}-signer`}>Quem assina</Label>
                        <Select
                          value={signer}
                          disabled={pending}
                          onValueChange={(next) =>
                            form.setValue(
                              `signatures.${index}.name`,
                              next === "custom" ? "" : SIGNER_NAMES[next as Exclude<Signer, "custom">],
                              { shouldDirty: true, shouldValidate: form.formState.isSubmitted },
                            )
                          }
                        >
                          <SelectTrigger id={`signature-${index}-signer`} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {signerOptions(kind).map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {signer === "custom" ? (
                        <InputText<Values>
                          id={`signature-${index}-name`}
                          name={`signatures.${index}.name`}
                          label="Nome"
                          required
                          placeholder="Informe o nome"
                          disabled={pending}
                        />
                      ) : null}
                      <InputText<Values>
                        id={`signature-${index}-role`}
                        name={`signatures.${index}.role`}
                        label="Cargo"
                        placeholder="Informe o cargo"
                        disabled={pending}
                      />
                    </div>
                    {signatures.fields.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="mt-6 shrink-0"
                        aria-label="Remover assinatura"
                        disabled={pending}
                        onClick={() => signatures.remove(index)}
                      >
                        <X className="size-4" />
                      </Button>
                    ) : null}
                  </div>
                  );
                })}
                {signatures.fields.length < CERTIFICATE_LIMITS.maxSignatures ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-1.5"
                    disabled={pending}
                    onClick={() => signatures.append({ name: "", role: "" })}
                  >
                    <Plus className="size-4" />
                    Adicionar assinatura
                  </Button>
                ) : null}
            </EditorBlock>
          </Accordion>

          <div className="space-y-2 lg:sticky lg:top-20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-foreground">Prévia</p>
                {previewOptions.length > 0 ? (
                  <Select value={previewId ?? SAMPLE} onValueChange={(v) => setPreviewId(v === SAMPLE ? undefined : v)}>
                    <SelectTrigger aria-label="Prévia com" className="h-8 w-auto min-w-44 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SAMPLE}>Dados de exemplo</SelectItem>
                      {previewOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
              </div>
              {serverDocuments ? (
                <Button type="button" variant="outline" className="gap-1.5" disabled={pending || previewing} onClick={() => void previewPdf()}>
                  <FileText className="size-4" />
                  {previewing ? "Gerando..." : "Ver em PDF"}
                </Button>
              ) : null}
            </div>
            <div data-testid="certificate-preview">
            <CertificateSheet
              certificate={sample}
              template={{ ...values, artwork: artworkOf(values) }}
              logoUrl={logoUrl}
              artworkUrl={artworkUrl}
              onBlockMove={
                isCustom && !pending
                  ? (block, position) => form.setValue("positions", { ...form.getValues("positions"), [block]: position }, { shouldDirty: true })
                  : undefined
              }
            />
            </div>
            <p className="text-xs text-muted-foreground">
              {previewId && realData ? "Dados de verdade, como sairiam agora." : "Dados de exemplo."}
            </p>
          </div>
        </div>

        <SettingsSaveBar visible={dirty} onDiscard={() => form.reset()} pending={pending} />
      </form>
      {confirmDialog}
    </FormProvider>
  );
}
