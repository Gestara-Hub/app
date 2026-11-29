"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, useWatch, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Award,
  ChevronDown,
  ClipboardCheck,
  Ruler,
  ChevronUp,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "@/lib/toast";
import {
  FieldShell,
  InputText,
  SegmentedChoiceField,
  SelectField,
  SectionBar,
  SwitchField,
  toggleSectionClass,
  fieldAria,
} from "@/components/form";
import { BeltBadge } from "@/components/shared/belt-badge";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogClose, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  BELT_COLOR_META,
  CRITERIA_TYPE_LABELS,
  PROGRESSION_TEMPLATES,
  extractTipColorFromText,
  resolveTrackStyle,
  trackUsesAges,
} from "@/lib/progression-tracks";
import { cn } from "@/lib/utils";
import { getFieldErrors } from "@gestarahub/core/api-error";
import { handleFormApiError } from "@/lib/form-errors";
import {
  CONCEPT_GRADES,
  defaultPassingGrade,
  formatGrade,
  normalizePassingGrade,
} from "@gestarahub/core/grades";
import type {
  AssessmentScale,
  Category,
  CreateCategory,
  ModalityAssessmentSettings,
  ModalityColorKey,
  ModalityProgressionTrack,
  ProgressionBeltColor,
  ProgressionCriteriaType,
  ProgressionLevelStep,
  ProgressionTrackTemplateKey,
} from "@gestarahub/contracts";
import {
  measureSuggestionsFor,
  segmentDefaultAssessments,
  segmentDefaultTrack,
  vocabularyForTrack,
  type BusinessSegmentPreset,
} from "@/lib/business-segment-presets";
import { ModalityMeasuresEditor, newMeasureKey } from "@/features/measurements";
import { useConfirmAction } from "@/components/shared/confirm-action-dialog";
import { useCategories, useCreateCategory, useUpdateCategory } from "@/features/categories";
import { suggestionsNotTaken } from "@/lib/text";
import { useBusinessSegment } from "@/features/settings";
import { useClients } from "@/features/clients";
import { plural } from "@gestarahub/core/format";
import { modalityFormSchema, type ModalityFormValues } from "../modality-schema";
import { isModalityColor, modalityColorKeys, nextModalityColor } from "@gestarahub/core/modality-colors";
import { ModalityColorPicker } from "./modality-color-picker";

const QUICK_MODALITY_SUGGESTIONS = [
  "Jiu-Jitsu",
  "No-Gi / Submission",
  "Muay Thai",
  "Boxe",
  "Judô",
  "Karatê",
  "Kickboxing",
  "Taekwondo",
  "Capoeira",
  "MMA",
  "Wrestling",
  "Krav Maga",
] as const;

/** Nota minima no campo de texto ("6", "60", "C"; apto nao tem campo). */
function passingGradeText(scale: AssessmentScale, value: ModalityAssessmentSettings["passingGrade"]): string {
  if (scale === "pass_fail") return "pass";
  return typeof value === "number" ? formatGrade(scale, value) : String(value);
}

function toDefaults(modality: Category | undefined, segment: BusinessSegmentPreset): ModalityFormValues {
  // Modalidade nova: a area sugere (ligada em idiomas, musica e cursos livres).
  const assessments = modality ? modality.assessments : segmentDefaultAssessments(segment);
  const scale = assessments?.scale ?? "zero_ten";
  return {
    name: modality?.name ?? "",
    color: modality?.color ?? "",
    active: modality ? modality.status === "active" : true,
    assessmentsEnabled: Boolean(assessments?.enabled),
    assessmentScale: scale,
    passingGrade: passingGradeText(scale, assessments?.passingGrade ?? defaultPassingGrade(scale)),
    resultMode: assessments?.resultMode ?? "average",
    minAttendance: assessments?.minAttendancePercent ? String(assessments.minAttendancePercent) : "",
    measurementsEnabled: Boolean(modality?.measurements?.enabled),
    measures: (modality?.measurements?.measures ?? []).map((m) => ({ ...m, key: newMeasureKey() })),
  };
}

const SCALE_OPTIONS: { value: AssessmentScale; label: string }[] = [
  { value: "zero_ten", label: "0 a 10" },
  { value: "zero_hundred", label: "0 a 100" },
  { value: "concept", label: "A a E" },
  { value: "pass_fail", label: "Apto ou não" },
];

const RESULT_MODE_OPTIONS = [
  { value: "average", label: "Média com pesos" },
  { value: "sum", label: "Soma dos pontos" },
];

const BELT_COLORS = Object.keys(BELT_COLOR_META) as ProgressionBeltColor[];
/** Cores do estilo nivel: as mesmas, sem a "Neutra" (sem cor ja e o neutro). */
const LEVEL_COLORS = BELT_COLORS.filter((c) => c !== "slate");
const NO_COLOR = "none";
/** Campo de idade compacto, sem as setinhas do input numerico. */
const AGE_INPUT_CLASS =
  "h-9 w-16 px-2 text-base tabular-nums md:h-7 md:text-xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

type TemplateKey = Exclude<ProgressionTrackTemplateKey, "custom">;
const ALL_TEMPLATE_KEYS = Object.keys(PROGRESSION_TEMPLATES) as TemplateKey[];

function isTemplateKey(value: string): value is TemplateKey {
  return Object.prototype.hasOwnProperty.call(PROGRESSION_TEMPLATES, value);
}

/** Assinatura comparavel da trilha: niveis e metas (ignora ids e o rotulo do modelo). */
function trackSignature(t: ModalityProgressionTrack): string {
  return JSON.stringify({
    criteriaType: t.criteriaType,
    targetAttendances: t.targetAttendances,
    targetMonths: t.targetMonths,
    levels: t.levels.map((l) => [l.name.trim(), l.color ?? null, l.tipColor ?? null, l.maxSubLevels, l.minAge ?? null, l.maxAge ?? null]),
  });
}

/** A trilha foi personalizada (difere de todos os modelos)? */
function isCustomizedTrack(t: ModalityProgressionTrack): boolean {
  const signature = trackSignature(t);
  return !ALL_TEMPLATE_KEYS.some((k) => trackSignature(PROGRESSION_TEMPLATES[k].track) === signature);
}

interface ModalityFormProps {
  modality?: Category;
  onSuccess: () => void;
  onCancel?: () => void;
  formId: string;
  isPage?: boolean;
}

export function ModalityForm({
  modality,
  onSuccess,
  onCancel,
  formId,
  isPage = false,
}: ModalityFormProps) {
  const isEdit = Boolean(modality);
  const createMut = useCreateCategory();
  const updateMut = useUpdateCategory();
  const pending = createMut.isPending || updateMut.isPending;
  const segment = useBusinessSegment();
  const { confirm: confirmAction, dialog: confirmDialog } = useConfirmAction();
  const { data: clients } = useClients(undefined, isEdit);

  const [showLevelsEditor, setShowLevelsEditor] = useState(false);
  // Trilha ligada sem etapa: erro no bloco da trilha, conferido ao salvar (doc 07 §2.10).
  const [trackChecked, setTrackChecked] = useState(false);
  const [isCustomizePulsing, setIsCustomizePulsing] = useState(false);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const triggerCustomizePulse = () => {
    if (pulseTimerRef.current) {
      clearTimeout(pulseTimerRef.current);
    }
    setIsCustomizePulsing(true);
    pulseTimerRef.current = setTimeout(() => {
      setIsCustomizePulsing(false);
    }, 3600);
  };

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current) {
        clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const [track, setTrack] = useState<ModalityProgressionTrack>(() => {
    if (modality?.progressionTrack) {
      return structuredClone(modality.progressionTrack);
    }
    return segmentDefaultTrack(segment, modality?.name ?? "");
  });

  const form = useForm<ModalityFormValues>({
    resolver: zodResolver(modalityFormSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: toDefaults(modality, segment),
  });
  const assessmentsOn = useWatch({ control: form.control, name: "assessmentsEnabled" });
  const measurementsOn = useWatch({ control: form.control, name: "measurementsEnabled" });
  const assessmentScale = useWatch({ control: form.control, name: "assessmentScale" });
  const resultMode = useWatch({ control: form.control, name: "resultMode" });
  const numericScale = assessmentScale === "zero_ten" || assessmentScale === "zero_hundred";
  const scaleTop = assessmentScale === "zero_hundred" ? 100 : 10;
  const sumMode = numericScale && resultMode === "sum";
  // Trocar a escala volta a nota minima para o padrao dela (6 / 60 / C / apto).
  const lastScaleRef = useRef(assessmentScale);
  useEffect(() => {
    if (lastScaleRef.current === assessmentScale) return;
    lastScaleRef.current = assessmentScale;
    form.setValue("passingGrade", passingGradeText(assessmentScale, defaultPassingGrade(assessmentScale)), {
      shouldDirty: true,
    });
  }, [assessmentScale, form]);

  const watchedName = useWatch({ control: form.control, name: "name" }) ?? "";

  // Faixa etaria por nivel: ligada quando a trilha ja tem idade (ex.: modelo
  // de Jiu-Jitsu) ou quando o usuario liga o interruptor.
  const [agesEnabled, setAgesEnabled] = useState(false);
  const showAges = agesEnabled || trackUsesAges(track);

  // Estilo vem da trilha (faixa nas lutas, nivel nas demais), nao da area.
  const trackStyle = resolveTrackStyle(track);
  const isBelt = trackStyle === "belt";
  // Palavras da trilha em edicao (desligada ou vazia = as da area).
  const vocabulary = vocabularyForTrack(track, segment.vocabulary);
  // "Faixa" so no estilo faixa: trilha ainda vazia cai na area, e numa academia
  // de luta com trilha de niveis (ex.: Yoga) a palavra vira "Nível".
  const levelWord = isBelt ? "Faixa" : vocabulary.level === "Faixa" ? "Nível" : vocabulary.level;
  const levelPluralWord = isBelt
    ? "Faixas"
    : vocabulary.level === "Faixa"
      ? "Níveis"
      : vocabulary.levelPlural;
  // So o que ainda nao existe: clicar numa modalidade ja criada so levaria ao erro de nome repetido (achado 24).
  const { data: existingModalities } = useCategories();
  // Cor no Calendario: a escolhida; sem escolha, a atual da modalidade (salva
  // ou pela ordem) ou, na nova, a primeira livre. Calculada na hora, porque as
  // modalidades podem chegar depois de abrir (doc 07 §2.8).
  const pickedColor = useWatch({ control: form.control, name: "color" });
  const shownColor = isModalityColor(pickedColor)
    ? pickedColor
    : modality
      ? (modalityColorKeys(existingModalities ?? [modality]).get(modality.id) ?? "blue")
      : nextModalityColor(existingModalities ?? []);
  const colorUsedBy = useMemo(() => {
    if (!existingModalities) return undefined;
    const map: Partial<Record<ModalityColorKey, string[]>> = {};
    const assigned = modalityColorKeys(existingModalities);
    for (const item of existingModalities) {
      if (item.id === modality?.id) continue;
      const color = assigned.get(item.id);
      if (!color) continue;
      (map[color] ??= []).push(item.name);
    }
    return map;
  }, [existingModalities, modality?.id]);
  const quickSuggestions: readonly string[] = suggestionsNotTaken(
    segment.id === "martial_arts" ? QUICK_MODALITY_SUGGESTIONS : segment.defaultModalities,
    (existingModalities ?? []).map((category) => category.name),
  );
  const suggestedTemplates = segment.trackTemplates;
  const otherTemplates = ALL_TEMPLATE_KEYS.filter((k) => !suggestedTemplates.includes(k));

  async function applyTemplate(key: TemplateKey) {
    if (key === track.templateKey || !isTemplateKey(key)) return;
    // So pergunta quando ha personalizacao de verdade (niveis ou metas diferentes
    // de qualquer modelo); trocar entre modelos intactos e direto.
    // Na edicao avisa sempre: quem ja tem nivel volta ao 1o da nova trilha, sem grau.
    const customized = isCustomizedTrack(track);
    if (
      (customized || isEdit) &&
      !(await confirmAction({
        title: "Trocar o modelo da trilha?",
        description: [
          customized ? "Os níveis e metas que você personalizou serão substituídos pelos do modelo." : null,
          isEdit ? "Quem já tem nível nesta modalidade volta ao primeiro da nova trilha, sem grau." : null,
        ]
          .filter(Boolean)
          .join(" "),
        confirmLabel: "Trocar modelo",
      }))
    ) {
      return;
    }
    const next = structuredClone(PROGRESSION_TEMPLATES[key].track);
    setTrack({ ...next, enabled: true });
  }

  const handleSelectQuickSuggestion = (suggestion: string) => {
    form.setValue("name", suggestion, {
      shouldValidate: true,
      shouldDirty: true,
    });
    const inferred = segmentDefaultTrack(segment, suggestion);
    setTrack(inferred);
    if (inferred.enabled) {
      triggerCustomizePulse();
    } else {
      setIsCustomizePulsing(false);
    }
  };

  const criteriaSummaryText =
    track.criteriaType === "attendance"
      ? `evolução a cada ${track.targetAttendances ?? 24} aulas`
      : track.criteriaType === "time"
        ? `evolução a cada ${track.targetMonths ?? 6} meses`
        : track.criteriaType === "attendance_and_time"
          ? `evolução a cada ${track.targetAttendances ?? 30} aulas e ${track.targetMonths ?? 6} meses`
          : "avaliação do professor";

  const updateStep = (index: number, patch: Partial<ProgressionLevelStep>) => {
    setTrack((prev) => ({
      ...prev,
      templateKey: "custom",
      levels: prev.levels.map((step, i) => {
        if (i !== index) return step;
        const nextStep = { ...step, ...patch };
        if (isBelt && patch.name !== undefined && patch.tipColor === undefined && nextStep.color) {
          const detectedTip = extractTipColorFromText(
            patch.name,
            nextStep.color,
          );
          nextStep.tipColor = detectedTip ?? undefined;
        }
        return nextStep;
      }),
    }));
  };

  const reorderSteps = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    setTrack((prev) => {
      if (toIndex >= prev.levels.length) return prev;
      const next = [...prev.levels];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return { ...prev, templateKey: "custom", levels: next };
    });
  };

  const removeStep = (index: number) => {
    setTrack((prev) => ({
      ...prev,
      templateKey: "custom",
      levels: prev.levels.filter((_, i) => i !== index),
    }));
  };

  const addStep = () => {
    setShowLevelsEditor(true);
    setTrack((prev) => ({
      ...prev,
      templateKey: "custom",
      levels: [
        ...prev.levels,
        isBelt
          ? {
              id: `lvl-${Date.now()}`,
              name: `Faixa ${prev.levels.length + 1}`,
              color: "blue",
              maxSubLevels: 4,
            }
          : {
              id: `lvl-${Date.now()}`,
              name: `${levelWord} ${prev.levels.length + 1}`,
              maxSubLevels: 0,
            },
      ],
    }));
  };

  const trackMissingSteps = track.enabled && track.levels.length === 0;
  const trackError =
    trackChecked && trackMissingSteps
      ? `Adicione pelo menos 1 etapa na ${vocabulary.trackTitle.toLowerCase()} ou desligue a trilha.`
      : undefined;
  const checkTrack = () => {
    setTrackChecked(true);
    if (trackMissingSteps) setShowLevelsEditor(true);
    return !trackMissingSteps;
  };

  const onSubmit = form.handleSubmit(async (values) => {
    if (!checkTrack()) return;

    const sanitizedTrack: ModalityProgressionTrack = {
      ...track,
      style: trackStyle,
      levels: track.levels.map((l, idx) => ({
        ...l,
        name: l.name.trim() || `${levelWord} ${idx + 1}`,
        // Estilo nivel: sem ponta e sem subniveis (graus sao so das faixas).
        ...(isBelt ? {} : { tipColor: undefined, maxSubLevels: 0 }),
      })),
    };

    // Etapa apagada com aluno nela: avisa antes (o aluno volta ao 1o nivel da
    // idade, sem grau). Trocar o modelo inteiro ja confirmou no clique (ALU-27).
    if (isEdit && modality) {
      const before = modality.progressionTrack?.levels ?? [];
      const keptIds = new Set(sanitizedTrack.levels.map((l) => l.id));
      const removedIds = new Set(before.filter((l) => !keptIds.has(l.id)).map((l) => l.id));
      const partial = removedIds.size > 0 && removedIds.size < before.length;
      const onRemoved = partial
        ? (clients ?? []).filter((c) => {
            const levelId = c.progressions?.[modality.id]?.levelId;
            return Boolean(levelId && removedIds.has(levelId));
          }).length
        : 0;
      if (onRemoved > 0) {
        const ok = await confirmAction({
          title: "Remover etapa em uso?",
          description: `${plural(onRemoved, "aluno está", "alunos estão")} numa etapa removida e ${onRemoved === 1 ? "volta" : "voltam"} ao primeiro nível da idade, sem grau.`,
          confirmLabel: "Remover mesmo assim",
          variant: "default",
        });
        if (!ok) return;
      }
    }

    const passing = normalizePassingGrade(values.assessmentScale, values.passingGrade);
    const numericScale = values.assessmentScale === "zero_ten" || values.assessmentScale === "zero_hundred";
    const assessments: ModalityAssessmentSettings = {
      enabled: values.assessmentsEnabled,
      scale: values.assessmentScale,
      passingGrade: passing.ok ? passing.value : defaultPassingGrade(values.assessmentScale),
      ...(numericScale && values.resultMode === "sum" ? { resultMode: "sum" as const } : {}),
      ...(values.minAttendance.trim() ? { minAttendancePercent: Number(values.minAttendance.trim()) } : {}),
    };
    // Medidas: sempre vai a lista (desligar guarda as medidas para religar depois).
    const measurements = {
      enabled: values.measurementsEnabled,
      measures: values.measures.map(({ key: _key, ...m }) => {
        void _key;
        return m;
      }),
    };
    const sendMeasurements = values.measurementsEnabled || values.measures.length > 0 || Boolean(modality?.measurements);

    try {
      if (isEdit && modality) {
        await updateMut.mutateAsync({
          id: modality.id,
          payload: {
            name: values.name,
            ...(isModalityColor(values.color) ? { color: values.color } : {}),
            progressionTrack: sanitizedTrack,
            assessments,
            ...(sendMeasurements ? { measurements } : {}),
            status: values.active ? "active" : "inactive",
          },
        });
        toast.success("Modalidade atualizada com sucesso.");
      } else {
        const payload: CreateCategory = {
          name: values.name,
          // Sem escolha, o servico poe a primeira cor livre (a mesma sugerida aqui).
          ...(isModalityColor(values.color) ? { color: values.color } : {}),
          progressionTrack: sanitizedTrack,
          assessments,
          ...(sendMeasurements ? { measurements } : {}),
        };
        await createMut.mutateAsync(payload);
        toast.success("Modalidade criada com sucesso.");
      }
      onSuccess();
    } catch (error) {
      // Campos do servico com nome diferente no formulario: traduz e deixa o
      // helper marcar e focar o primeiro (doc 07 §2.10).
      const fields = getFieldErrors(error);
      const mapped = fields
        ? {
            ...(error as object),
            fields: fields.map((f) => ({
              ...f,
              field:
                f.field === "assessments.minAttendancePercent"
                  ? "minAttendance"
                  : f.field === "measurements"
                    ? "measures"
                    : f.field.startsWith("assessments.")
                      ? "passingGrade"
                      : f.field,
            })),
          }
        : error;
      handleFormApiError(mapped, form, "Não foi possível salvar a modalidade.");
    }
  }, () => {
    checkTrack();
  });

  const showAttendanceGoal =
    track.criteriaType === "attendance" ||
    track.criteriaType === "attendance_and_time";
  const showTimeGoal =
    track.criteriaType === "time" ||
    track.criteriaType === "attendance_and_time";

  const FormBodyWrapper = isPage ? "div" : DialogBody;

  return (
    <FormProvider {...form}>
      {confirmDialog}
      <form
        id={formId}
        onSubmit={onSubmit}
        noValidate
        className={cn(
          "flex flex-col min-h-0 flex-1",
          isPage ? "overflow-visible" : "overflow-hidden"
        )}
      >
        <FormBodyWrapper className={isPage ? "space-y-4 p-6" : "space-y-3.5"}>
          <div className="space-y-2">
            <InputText<ModalityFormValues>
              name="name"
              label="Nome da modalidade"
              placeholder="Informe o nome da modalidade"
              required
              disabled={pending}
            />

            {!isEdit && quickSuggestions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] text-muted-foreground mr-0.5">
                  Sugestões:
                </span>
                {quickSuggestions.map((suggestion) => {
                  const isSelected =
                    watchedName.trim().toLowerCase() ===
                    suggestion.toLowerCase();
                  return (
                    <button
                      key={suggestion}
                      type="button"
                      disabled={pending}
                      onClick={() => handleSelectQuickSuggestion(suggestion)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                        isSelected
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border/70 bg-muted/30 text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      <span>+ {suggestion}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <ModalityColorPicker
            value={shownColor}
            onChange={(color) => form.setValue("color", color, { shouldDirty: true })}
            usedBy={colorUsedBy}
            disabled={pending}
          />

          {/* Bloco da trilha de progresso (titulo conforme a area) */}
          <FieldShell error={trackError}>
          <div className={toggleSectionClass(track.enabled)}>
            <SectionBar visible={track.enabled} />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Award className="size-4 text-primary shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground leading-tight">
                    {vocabulary.trackTitle}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Ordem de evolução e meta para avaliação dos alunos.
                  </p>
                </div>
              </div>
              <Switch
                checked={track.enabled}
                onCheckedChange={(checked) => {
                  if (checked && track.templateKey !== "custom") {
                    const inferred = segmentDefaultTrack(segment, watchedName);
                    setTrack({ ...inferred, enabled: true });
                  } else {
                    setTrack((prev) => ({ ...prev, enabled: checked }));
                  }
                  if (checked) {
                    triggerCustomizePulse();
                  } else {
                    setIsCustomizePulsing(false);
                  }
                }}
                disabled={pending}
                aria-label={`Ativar ${vocabulary.trackTitle.toLowerCase()}`}
              />
            </div>

            {track.enabled ? (
              <div className="space-y-3 pt-2.5 border-t border-border/50">
                {/* Preview visual limpo (1 olhar, sem caixas aninhadas) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {track.levels.map((step, idx) => (
                    <span
                      key={step.id}
                      className="inline-flex items-center gap-1"
                    >
                      <BeltBadge
                        levelName={step.name || levelWord}
                        color={step.color}
                        variant={trackStyle}
                        tipColor={step.tipColor ?? null}
                        subLevel={step.maxSubLevels}
                        maxSubLevels={step.maxSubLevels}
                        subLevelLabelMode="count"
                        size="xs"
                      />
                      {idx < track.levels.length - 1 ? (
                        <span className="text-[10px] text-muted-foreground/50">
                          →
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>

                {/* Barra destacada de resumo da regra + botão Personalizar com pulso temporário */}
                {/* No celular empilha: regra em cima (texto inteiro), botao embaixo. */}
                {/* Direto no bloco ligado, sem outro card dentro (doc 07 §2.9). */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] min-w-0">
                    <span className="font-medium text-muted-foreground shrink-0">
                      Regra atual:
                    </span>
                    <span className="inline-flex items-center rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                      {criteriaSummaryText}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setIsCustomizePulsing(false);
                      setShowLevelsEditor((prev) => !prev);
                    }}
                    className={cn(
                      "w-full px-2 text-[11px] font-semibold border-primary/35 text-primary hover:bg-primary/10 hover:text-primary shrink-0 sm:w-auto",
                      !showLevelsEditor &&
                        isCustomizePulsing &&
                        "motion-safe:animate-attention-ring",
                    )}
                  >
                    {showLevelsEditor ? (
                      <>
                        Concluir personalização
                        <ChevronUp className="size-3.5" />
                      </>
                    ) : (
                      <>
                        Personalizar regras e níveis
                        <ChevronDown className="size-3.5" />
                      </>
                    )}
                  </Button>
                </div>

                {/* Painel expansível: Critério/Meta + Editor de Níveis */}
                {showLevelsEditor ? (
                  <div className="space-y-3 pt-2.5 border-t border-border/50">
                    {/* Modelo da trilha: os da area primeiro */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        Modelo
                      </label>
                      <Select
                        value={track.templateKey ?? "custom"}
                        onValueChange={(val) => {
                          // O Select pode emitir "" (ex.: quando a opcao "Personalizado"
                          // some da lista); so modelos conhecidos sao aplicados.
                          if (isTemplateKey(val)) void applyTemplate(val);
                        }}
                      >
                        <SelectTrigger className="h-9 w-full bg-background text-base md:h-8 md:text-xs">
                          <SelectValue>
                            {track.templateKey && track.templateKey !== "custom"
                              ? (PROGRESSION_TEMPLATES[track.templateKey]?.label ?? "Personalizado")
                              : "Personalizado"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {track.templateKey === "custom" ? (
                            <SelectItem value="custom" className="text-xs" disabled>
                              Personalizado
                            </SelectItem>
                          ) : null}
                          <SelectGroup>
                            <SelectLabel className="text-[10px]">Sugeridos</SelectLabel>
                            {suggestedTemplates.map((key) => (
                              <SelectItem key={key} value={key} className="text-xs">
                                {PROGRESSION_TEMPLATES[key].label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                          <SelectSeparator />
                          <SelectGroup>
                            <SelectLabel className="text-[10px]">Outros modelos</SelectLabel>
                            {otherTemplates.map((key) => (
                              <SelectItem key={key} value={key} className="text-xs">
                                {PROGRESSION_TEMPLATES[key].label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Critério e meta para avançar */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        {isBelt
                          ? "Quando troca de faixa ou grau"
                          : `Quando avança de ${levelWord.toLowerCase()}`}
                      </label>
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <Select
                          value={track.criteriaType}
                          onValueChange={(val) =>
                            setTrack((prev) => ({
                              ...prev,
                              criteriaType: val as ProgressionCriteriaType,
                            }))
                          }
                        >
                          <SelectTrigger className="h-9 w-full min-w-0 flex-1 bg-background text-base md:h-8 md:text-xs">
                            <SelectValue>
                              {CRITERIA_TYPE_LABELS[track.criteriaType]}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {(
                              Object.keys(
                                CRITERIA_TYPE_LABELS,
                              ) as ProgressionCriteriaType[]
                            ).map((crit) => (
                              <SelectItem
                                key={crit}
                                value={crit}
                                className="text-xs"
                              >
                                {CRITERIA_TYPE_LABELS[crit]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        {showAttendanceGoal ? (
                          <div
                            className="relative shrink-0 w-24"
                            title="Meta de presenças"
                          >
                            <Input
                              type="number"
                              min={1}
                              max={500}
                              value={track.targetAttendances ?? 30}
                              onChange={(e) =>
                                setTrack((prev) => ({
                                  ...prev,
                                  targetAttendances: Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  ),
                                }))
                              }
                              className="h-9 bg-background pr-11 text-base tabular-nums md:h-8 md:text-xs"
                            />
                            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                              aulas
                            </span>
                          </div>
                        ) : null}

                        {showTimeGoal ? (
                          <div
                            className="relative shrink-0 w-24"
                            title="Tempo mínimo em meses"
                          >
                            <Input
                              type="number"
                              min={1}
                              max={120}
                              value={track.targetMonths ?? 6}
                              onChange={(e) =>
                                setTrack((prev) => ({
                                  ...prev,
                                  targetMonths: Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  ),
                                }))
                              }
                              className="h-9 bg-background pr-12 text-base tabular-nums md:h-8 md:text-xs"
                            />
                            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                              meses
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Lista de níveis editáveis */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-medium text-muted-foreground">
                          {levelPluralWord} da trilha ({track.levels.length})
                        </label>
                        <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground sm:mr-2">
                          <Switch
                            checked={showAges}
                            onCheckedChange={(checked) => {
                              setAgesEnabled(checked);
                              // Desligar apaga as idades: a trilha volta a valer para todos.
                              // Sem idade cadastrada, nao ha o que apagar (nao vira "personalizado").
                              if (!checked && trackUsesAges(track)) {
                                setTrack((prev) => ({
                                  ...prev,
                                  templateKey: "custom",
                                  levels: prev.levels.map((l) => ({ ...l, minAge: undefined, maxAge: undefined })),
                                }));
                              }
                            }}
                            aria-label="Definir idade por nível"
                            className="scale-75"
                          />
                          Idade por {levelWord.toLowerCase()}
                        </label>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={addStep}
                          className="hidden px-2 text-[11px] sm:inline-flex"
                        >
                          <Plus className="size-3" />
                          Adicionar {levelWord.toLowerCase()}
                        </Button>
                      </div>
                    {/* Celular: faixas direto no bloco (sem caixa dentro da caixa); computador: lista com borda. */}
                    <div className="divide-y divide-border/60 sm:overflow-hidden sm:rounded-lg sm:border sm:bg-background">
                      {track.levels.map((step, index) => (
                        <div
                          key={step.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedIndex(index);
                            e.dataTransfer.effectAllowed = "move";
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            if (
                              draggedIndex !== null &&
                              draggedIndex !== index
                            ) {
                              reorderSteps(draggedIndex, index);
                              setDraggedIndex(index);
                            }
                            if (dragOverIndex !== index) {
                              setDragOverIndex(index);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDraggedIndex(null);
                            setDragOverIndex(null);
                          }}
                          onDragEnd={() => {
                            setDraggedIndex(null);
                            setDragOverIndex(null);
                          }}
                          className={cn(
                            // Celular: linha 1 = arrastar, ordem, nome e lixeira; linha 2 = cor e graus; idade embaixo.
                            // Computador: tudo numa linha na ordem do codigo (sm:order-none).
                            "flex flex-wrap items-center gap-x-1.5 gap-y-2 py-2.5 transition-colors sm:gap-y-1.5 sm:px-2 sm:py-1.5",
                            draggedIndex === index
                              ? "bg-primary/10 opacity-80"
                              : "hover:bg-muted/25",
                          )}
                        >
                          <span
                            className="order-1 inline-flex shrink-0 cursor-grab items-center gap-0.5 text-muted-foreground/60 hover:text-foreground active:cursor-grabbing sm:order-none"
                            title="Arraste para reordenar"
                          >
                            <GripVertical className="size-3.5" />
                            <span className="w-4 text-center text-[11px] font-semibold text-muted-foreground tabular-nums">
                              {index + 1}º
                            </span>
                          </span>

                          <Input
                            value={step.name}
                            onChange={(e) =>
                              updateStep(index, { name: e.target.value })
                            }
                            onDragStart={(e) => e.stopPropagation()}
                            draggable={false}
                            placeholder={vocabulary.levelName}
                            className="order-2 h-9 min-w-0 flex-1 border-input bg-background px-2 text-base shadow-none hover:border-input focus:border-input focus:bg-background sm:order-none sm:min-w-[130px] md:h-7 md:border-transparent md:bg-transparent md:text-xs"
                          />

                          {isBelt ? (
                            <>
                            {/* Seletor Múltiplo de Cores (Até 2 cores: 1ª Faixa, 2ª Ponta) */}
                            <Popover>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  className="order-5 inline-flex h-9 min-w-0 flex-1 items-center justify-between gap-1.5 rounded-md border border-input bg-background px-2 text-base shadow-2xs transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:order-none sm:w-30 sm:flex-none sm:shrink-0 md:h-7 md:text-xs"
                                  title="Selecionar até 2 cores (1ª Faixa, 2ª Ponta)"
                                >
                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                    <span className="inline-flex items-center shrink-0">
                                      <span
                                        className={cn(
                                          "size-2.5 rounded-full shrink-0",
                                          BELT_COLOR_META[step.color ?? "slate"]
                                            ?.swatchClass,
                                        )}
                                      />
                                      {step.tipColor &&
                                      step.tipColor !== step.color ? (
                                        <span
                                          className={cn(
                                            "-ml-1 size-2.5 rounded-full shrink-0 ring-1 ring-background",
                                            BELT_COLOR_META[step.tipColor]
                                              ?.swatchClass,
                                          )}
                                        />
                                      ) : null}
                                    </span>
                                    <span className="min-w-0 break-words">
                                      {step.tipColor &&
                                      step.tipColor !== step.color
                                        ? `${BELT_COLOR_META[step.color ?? "slate"]?.label}/${BELT_COLOR_META[step.tipColor]?.label}`
                                        : BELT_COLOR_META[step.color ?? "slate"]?.label}
                                    </span>
                                  </span>
                                  <ChevronDown className="size-3.5 shrink-0 opacity-50" />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent
                                align="start"
                                onWheel={(e) => e.stopPropagation()}
                                onTouchMove={(e) => e.stopPropagation()}
                                className="w-60 p-2 space-y-1.5"
                              >
                                <div className="flex items-center justify-between px-1 pb-1 border-b border-border/60">
                                  <span className="text-[10px] font-medium text-muted-foreground">
                                    Até 2 cores (1ª faixa e 2ª ponta)
                                  </span>
                                  {step.tipColor &&
                                  step.tipColor !== step.color ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateStep(index, { tipColor: undefined })
                                      }
                                      className="text-[10px] font-medium text-primary hover:underline"
                                    >
                                      Só 1 cor
                                    </button>
                                  ) : null}
                                </div>

                                <div className="grid grid-cols-1 gap-0.5 max-h-80 overflow-y-auto overscroll-contain">
                                  {BELT_COLORS.map((colorKey) => {
                                    const isPrimary = step.color === colorKey;
                                    const isTip =
                                      step.tipColor === colorKey &&
                                      step.tipColor !== step.color;
                                    const isSelected = isPrimary || isTip;

                                    const handleToggleColor = () => {
                                      if (isTip) {
                                        // Clicou na 2ª cor -> desmarca a ponta
                                        updateStep(index, {
                                          tipColor: undefined,
                                        });
                                      } else if (isPrimary) {
                                        // Clicou na 1ª cor -> se tiver 2ª cor, a 2ª vira a 1ª cor
                                        if (
                                          step.tipColor &&
                                          step.tipColor !== step.color
                                        ) {
                                          updateStep(index, {
                                            color: step.tipColor,
                                            tipColor: undefined,
                                          });
                                        }
                                      } else {
                                        // Clicou em uma cor não selecionada -> entra como 2ª cor (ponta)
                                        updateStep(index, {
                                          tipColor: colorKey,
                                        });
                                      }
                                    };

                                    return (
                                      <div
                                        key={colorKey}
                                        className={cn(
                                          "group flex items-center justify-between rounded-md px-2 py-1 text-xs transition-colors",
                                          isSelected
                                            ? "bg-primary/10 text-foreground font-medium"
                                            : "hover:bg-muted/60 text-muted-foreground hover:text-foreground",
                                        )}
                                      >
                                        <button
                                          type="button"
                                          onClick={handleToggleColor}
                                          className="flex flex-1 items-center gap-2 text-left min-w-0"
                                        >
                                          <span
                                            className={cn(
                                              "size-3 rounded-full shrink-0",
                                              BELT_COLOR_META[colorKey]
                                                .swatchClass,
                                            )}
                                          />
                                          <span className="min-w-0 break-words">
                                            {BELT_COLOR_META[colorKey].label}
                                          </span>
                                        </button>

                                        {isPrimary ? (
                                          <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary shrink-0">
                                            1ª Faixa
                                          </span>
                                        ) : isTip ? (
                                          <button
                                            type="button"
                                            onClick={handleToggleColor}
                                            className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-secondary-foreground hover:bg-destructive/15 hover:text-destructive shrink-0"
                                            title="Clique para remover a ponta"
                                          >
                                            2ª Ponta ×
                                          </button>
                                        ) : (
                                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateStep(index, {
                                                  color: colorKey,
                                                  tipColor:
                                                    step.tipColor === colorKey
                                                      ? undefined
                                                      : step.tipColor,
                                                })
                                              }
                                              className="rounded border border-border/80 bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:border-primary/50"
                                              title="Definir como 1ª cor (principal)"
                                            >
                                              1ª
                                            </button>
                                            <button
                                              type="button"
                                              onClick={handleToggleColor}
                                              className="rounded border border-border/80 bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:border-primary/50"
                                              title="Definir como 2ª cor (ponta)"
                                            >
                                              2ª
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </PopoverContent>
                            </Popover>

                            {/* Graus da faixa */}
                            {(() => {
                              const unit = "graus";
                              const zeroLabel = "Sem graus";
                              return (
                                <Select
                                  value={String(step.maxSubLevels)}
                                  onValueChange={(val) =>
                                    updateStep(index, {
                                      maxSubLevels: Number(val),
                                    })
                                  }
                                >
                                  <SelectTrigger className="order-6 h-9 min-w-0 flex-1 px-2 text-base sm:order-none sm:w-25 sm:flex-none sm:shrink-0 md:h-7 md:text-xs">
                                    <SelectValue>
                                      {step.maxSubLevels === 0
                                        ? zeroLabel
                                        : `${step.maxSubLevels} ${unit}`}
                                    </SelectValue>
                                  </SelectTrigger>
                                  <SelectContent>
                                    {[0, 2, 3, 4, 5, 6].map((g) => (
                                      <SelectItem
                                        key={g}
                                        value={String(g)}
                                        className="text-xs"
                                      >
                                        {g === 0 ? zeroLabel : `${g} ${unit}`}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              );
                            })()}
                            </>
                          ) : (
                            /* Estilo nivel: uma cor opcional, sem ponta e sem graus */
                            <Select
                              value={step.color ?? NO_COLOR}
                              onValueChange={(val) =>
                                updateStep(index, {
                                  color: val === NO_COLOR ? undefined : (val as ProgressionBeltColor),
                                })
                              }
                            >
                              <SelectTrigger className="order-5 h-9 min-w-0 flex-1 px-2 text-base sm:order-none sm:w-30 sm:flex-none sm:shrink-0 md:h-7 md:text-xs" aria-label="Cor do nível">
                                <SelectValue>
                                  <span className="inline-flex items-center gap-1.5">
                                    {step.color ? (
                                      <span
                                        className={cn(
                                          "size-2.5 rounded-full shrink-0",
                                          BELT_COLOR_META[step.color].swatchClass,
                                        )}
                                      />
                                    ) : null}
                                    {step.color ? BELT_COLOR_META[step.color].label : "Sem cor"}
                                  </span>
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NO_COLOR} className="text-xs">
                                  Sem cor
                                </SelectItem>
                                {LEVEL_COLORS.map((colorKey) => (
                                  <SelectItem key={colorKey} value={colorKey} className="text-xs">
                                    <span className="inline-flex items-center gap-1.5">
                                      <span
                                        className={cn(
                                          "size-2.5 rounded-full shrink-0",
                                          BELT_COLOR_META[colorKey].swatchClass,
                                        )}
                                      />
                                      {BELT_COLOR_META[colorKey].label}
                                    </span>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}


                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="order-3 shrink-0 text-destructive/80 hover:text-destructive sm:order-none"
                            disabled={track.levels.length <= 1}
                            onClick={() => removeStep(index)}
                            aria-label={`Remover ${levelWord.toLowerCase()}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>

                          {/* Quebra de linha so no celular: cor e graus descem para a 2a linha. */}
                          <span aria-hidden className="order-4 h-0 basis-full sm:hidden" />

                          {/* Faixa etaria em linha propria (sem espremer a linha do nivel) */}
                          {showAges ? (
                            <div className="order-7 flex basis-full items-center gap-2 pb-0.5 text-xs text-muted-foreground sm:order-none sm:pl-9">
                              <span className="font-medium">Idade</span>
                              <Input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                max={120}
                                value={step.minAge ?? ""}
                                onChange={(e) =>
                                  updateStep(index, {
                                    minAge: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)),
                                  })
                                }
                                placeholder="de"
                                aria-label={`Idade mínima: ${step.name || levelWord}`}
                                className={AGE_INPUT_CLASS}
                              />
                              <span>a</span>
                              <Input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                max={120}
                                value={step.maxAge ?? ""}
                                onChange={(e) =>
                                  updateStep(index, {
                                    maxAge: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)),
                                  })
                                }
                                placeholder="até"
                                aria-label={`Idade máxima: ${step.name || levelWord}`}
                                className={AGE_INPUT_CLASS}
                              />
                              <span>anos</span>
                              <span className="hidden text-[11px] text-muted-foreground/70 sm:inline">
                                · vazio = sem limite
                              </span>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                    <Button type="button" variant="outline" onClick={addStep} className="sm:hidden">
                      <Plus className="size-4" />
                      Adicionar {levelWord.toLowerCase()}
                    </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          </FieldShell>

          {/* Avaliacoes e notas (doc 21 §2.1) */}
          <div className={toggleSectionClass(assessmentsOn)}>
            <SectionBar visible={assessmentsOn} />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <ClipboardCheck className="size-4 text-primary shrink-0" />
                <label htmlFor="assessmentsEnabled" className="text-sm font-semibold text-foreground leading-tight">
                  Esta modalidade tem avaliações
                </label>
              </div>
              <Controller
                control={form.control}
                name="assessmentsEnabled"
                render={({ field }) => (
                  <Switch
                    id="assessmentsEnabled"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={pending}
                  />
                )}
              />
            </div>
            {assessmentsOn ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Escala da nota</p>
                  <SegmentedChoiceField<ModalityFormValues>
                    name="assessmentScale"
                    ariaLabel="Escala da nota"
                    disabled={pending}
                    options={SCALE_OPTIONS}
                  />
                </div>
                {numericScale ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground">Como fecha o resultado</p>
                    <SegmentedChoiceField<ModalityFormValues>
                      name="resultMode"
                      ariaLabel="Como fecha o resultado"
                      disabled={pending}
                      options={RESULT_MODE_OPTIONS}
                    />
                    <p className="text-xs text-muted-foreground">
                      {sumMode
                        ? `Cada avaliação vale uma parte dos ${scaleTop} pontos.`
                        : "Cada avaliação tem um peso na média."}
                    </p>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
                  {assessmentScale === "concept" ? (
                    <div className="w-40">
                      <SelectField<ModalityFormValues>
                        name="passingGrade"
                        label="Nota mínima para aprovar"
                        clearable={false}
                        disabled={pending}
                        options={CONCEPT_GRADES.map((c) => ({ value: c, label: c }))}
                      />
                    </div>
                  ) : assessmentScale === "pass_fail" ? null : (
                    <Controller
                      control={form.control}
                      name="passingGrade"
                      render={({ field, fieldState }) => (
                        <FieldShell
                          id="passingGrade"
                          label={sumMode ? "Total mínimo para aprovar" : "Nota mínima para aprovar"}
                          required
                          error={fieldState.error?.message}
                        >
                          <Input
                            id="passingGrade"
                            inputMode={assessmentScale === "zero_ten" ? "decimal" : "numeric"}
                            autoComplete="off"
                            className="w-28 text-base tabular-nums md:text-sm"
                            disabled={pending}
                            {...field}
                            {...fieldAria("passingGrade", fieldState.error?.message)}
                          />
                        </FieldShell>
                      )}
                    />
                  )}
                  <Controller
                    control={form.control}
                    name="minAttendance"
                    render={({ field, fieldState }) => (
                      <FieldShell
                        id="minAttendance"
                        label="Frequência mínima (%)"
                        hint="Vazio, só a nota conta."
                        error={fieldState.error?.message}
                      >
                        <Input
                          id="minAttendance"
                          inputMode="numeric"
                          autoComplete="off"
                          className="w-28 text-base tabular-nums md:text-sm"
                          disabled={pending}
                          {...field}
                          {...fieldAria("minAttendance", fieldState.error?.message, "Vazio, só a nota conta.")}
                        />
                      </FieldShell>
                    )}
                  />
                </div>
                {assessmentScale === "pass_fail" ? (
                  <p className="text-xs text-muted-foreground">Aprova quem fica apto.</p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Testes e medidas (doc 21 §2.4, fase B) */}
          <div className={toggleSectionClass(measurementsOn)}>
            <SectionBar visible={measurementsOn} />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Ruler className="size-4 text-primary shrink-0" />
                <label htmlFor="measurementsEnabled" className="text-sm font-semibold text-foreground leading-tight">
                  Esta modalidade tem testes e medidas
                </label>
              </div>
              <Controller
                control={form.control}
                name="measurementsEnabled"
                render={({ field }) => (
                  <Switch
                    id="measurementsEnabled"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={pending}
                  />
                )}
              />
            </div>
            {measurementsOn ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">Medidas do aluno ao longo do tempo, como peso e tempo.</p>
                <Controller
                  control={form.control}
                  name="measures"
                  render={({ field, fieldState }) => (
                    <FieldShell invalid={Boolean(fieldState.error)}>
                      <ModalityMeasuresEditor
                        focusRef={field.ref}
                        value={field.value}
                        onChange={field.onChange}
                        suggestions={measureSuggestionsFor(segment)}
                        disabled={pending}
                        error={fieldState.error?.message}
                      />
                    </FieldShell>
                  )}
                />
              </div>
            ) : null}
          </div>

          {isEdit ? (
            <SwitchField<ModalityFormValues>
              name="active"
              label="Ativa"
              hint="Quando inativa, deixa de aparecer em novas turmas e no cadastro da equipe."
              disabled={pending}
            />
          ) : null}
        </FormBodyWrapper>

        {isPage ? (
          <div className="sticky bottom-0 z-20 border-t border-border/60 bg-background/95 backdrop-blur-sm p-4 sm:p-6 flex items-center justify-end gap-3 shadow-lg rounded-b-xl">
            {onCancel && (
              <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
                Cancelar
              </Button>
            )}
            <Button type="submit" disabled={pending}>
              {pending
                ? "Salvando..."
                : isEdit
                  ? "Salvar"
                  : "Adicionar"}
            </Button>
          </div>
        ) : (
          <DialogFooter saving={pending} className="p-6 pt-4 border-t border-border/40 shrink-0 bg-background">
            {onCancel ? (
              <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
                Cancelar
              </Button>
            ) : (
              <DialogClose asChild>
                <Button type="button" variant="outline" disabled={pending}>
                  Cancelar
                </Button>
              </DialogClose>
            )}
            <Button type="submit" disabled={pending}>
              {pending
                ? "Salvando..."
                : isEdit
                  ? "Salvar"
                  : "Adicionar"}
            </Button>
          </DialogFooter>
        )}
      </form>
    </FormProvider>
  );
}
