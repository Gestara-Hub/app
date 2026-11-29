"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertTriangle,
  Check,
  Pencil,
  Power,
  PowerOff,
  RotateCw,
  X,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { InputText } from "@/components/form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ListItemActionsMenu,
  ListItemContextMenu,
  type ListItemAction,
} from "@/components/shared/list-item-actions-menu";
import {
  ListContainer,
  ListRow,
  RecordStatusBadge,
} from "@/components/shared/list";
import { getErrorMessage, getFieldErrors } from "@gestarahub/core/api-error";
import { handleFormApiError } from "@/lib/form-errors";
import type { RecordStatus } from "@gestarahub/contracts";
import { useConfirmAction } from "./confirm-action-dialog";

/** Forma minima que uma entidade gerenciavel precisa ter. */
export interface ManagedEntity {
  id: string;
  name: string;
  status: RecordStatus;
}

interface MutationLike<TArgs> {
  mutateAsync: (args: TArgs) => Promise<unknown>;
  isPending: boolean;
}
interface QueryLike<T> {
  data?: T[];
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

export interface EntityManagerLabels {
  title: string;
  description: string;
  nameLabel: string;
  namePlaceholder: string;
  /** Texto descritivo abaixo do campo, explicando o que cadastrar (opcional). */
  nameHint?: string;
  nameRequired: string;
  createButton: string;
  empty: string;
  actionsTitle: string;
  editAriaLabel: string;
  loadError: string;
  createdToast: string;
  updatedToast: string;
  inactivatedToast: string;
  reactivatedToast: string;
  saveError: string;
  inactivateError: string;
  reactivateError: string;
}

type UpdateArgs = { id: string; payload: { name?: string; status?: RecordStatus } };

export interface EntityManagerDialogProps<T extends ManagedEntity> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: EntityManagerLabels;
  storageKey?: string;
  useList: () => QueryLike<T>;
  useCreate: () => MutationLike<{ name: string }>;
  useUpdate: () => MutationLike<UpdateArgs>;
  useInactivate: () => MutationLike<string>;
}

// --- Formulario de criacao -------------------------------------------------

function CreateForm({
  labels,
  createMut,
}: {
  labels: EntityManagerLabels;
  createMut: MutationLike<{ name: string }>;
}) {
  type Values = { name: string };
  const schema = z.object({ name: z.string().trim().min(1, labels.nameRequired) });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { name: "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await createMut.mutateAsync({ name: values.name });
      toast.success(labels.createdToast);
      form.reset({ name: "" });
    } catch (error) {
      handleFormApiError(error, form, labels.saveError);
    }
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="space-y-3">
        <InputText<Values>
          name="name"
          label={labels.nameLabel}
          placeholder={labels.namePlaceholder}
          hint={labels.nameHint}
          required
          disabled={createMut.isPending}
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={createMut.isPending}>
            {createMut.isPending ? "Salvando..." : labels.createButton}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}

// --- Linha em edicao (input inline) ----------------------------------------

function RowEditor<T extends ManagedEntity>({
  entity,
  labels,
  updateMut,
  onCancel,
  onSaved,
}: {
  entity: T;
  labels: EntityManagerLabels;
  updateMut: MutationLike<UpdateArgs>;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(entity.name);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `${useId()}-error`;
  // Erro do nome: aparece embaixo e o foco volta para o campo (doc 07 §2.10).
  const showError = (message: string) => {
    setError(message);
    // Depois de desenhar: durante a gravacao o campo fica travado.
    window.requestAnimationFrame(() => inputRef.current?.focus());
  };
  const pending = updateMut.isPending;

  // Foca via rAF (apos o restore de foco do menu); senao o context menu rouba.
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      showError(labels.nameRequired);
      return;
    }
    if (trimmed === entity.name) {
      onCancel();
      return;
    }
    try {
      await updateMut.mutateAsync({ id: entity.id, payload: { name: trimmed } });
      toast.success(labels.updatedToast);
      onSaved();
    } catch (err) {
      const nameError = getFieldErrors(err)?.find((f) => f.field === "name");
      if (nameError) showError(nameError.message);
      else toast.error(getErrorMessage(err, labels.saveError));
    }
  }

  return (
    <div className="bg-muted/20 px-3.5 py-2.5 sm:px-4">
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          value={name}
          aria-label={labels.editAriaLabel}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          disabled={pending}
          className="h-8 flex-1"
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void save();
            } else if (event.key === "Escape") {
              event.preventDefault();
              onCancel();
            }
          }}
        />
        <Button
          type="button"
          size="icon-sm"
          title="Salvar"
          aria-label="Salvar"
          disabled={pending}
          onClick={() => void save()}
        >
          <Check className="size-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          title="Cancelar"
          aria-label="Cancelar"
          disabled={pending}
          onClick={onCancel}
        >
          <X className="size-4" />
        </Button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// --- Linha em exibicao -----------------------------------------------------

function Row<T extends ManagedEntity>({
  entity,
  labels,
  onEdit,
  onInactivate,
  onReactivate,
}: {
  entity: T;
  labels: EntityManagerLabels;
  onEdit: (e: T) => void;
  onInactivate: (e: T) => void;
  onReactivate: (e: T) => void;
}) {
  const isActive = entity.status === "active";

  const actions: ListItemAction[] = [
    {
      key: "edit",
      label: "Editar",
      icon: <Pencil className="size-4" />,
      onSelect: () => onEdit(entity),
    },
    isActive
      ? {
          key: "inactivate",
          label: "Inativar",
          icon: <PowerOff className="size-4" />,
          onSelect: () => onInactivate(entity),
          destructive: true,
        }
      : {
          key: "reactivate",
          label: "Reativar",
          icon: <Power className="size-4" />,
          onSelect: () => onReactivate(entity),
        },
  ];

  const content = (
    <ListRow
      onClick={() => onEdit(entity)}
      canClick
      actions={
        <ListItemActionsMenu
          actions={actions}
          title={labels.actionsTitle}
          ariaLabel={`Ações de ${entity.name}`}
          variant="ghost"
        />
      }
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <p className="min-w-0 font-medium text-sm text-foreground break-words group-hover:text-primary transition-colors">
          {entity.name}
        </p>
        <RecordStatusBadge status={entity.status} />
      </div>
    </ListRow>
  );

  return (
    <ListItemContextMenu
      actions={actions}
      // Editar transforma a linha em input; impedir o restore de foco do menu
      // evita que ele roube o foco do input recem-montado.
      onCloseAutoFocus={(event) => event.preventDefault()}
    >
      {content}
    </ListItemContextMenu>
  );
}

function SkeletonRows() {
  return Array.from({ length: 3 }).map((_, i) => (
    <div
      key={i}
      className="flex items-center justify-between gap-4 px-4 py-3 sm:px-4.5"
    >
      <Skeleton className="h-4 w-36" />
      <Skeleton className="size-7 rounded-md shrink-0" />
    </div>
  ));
}

function EntityList<T extends ManagedEntity>({
  labels,
  query,
  updateMut,
  inactivateMut,
}: {
  labels: EntityManagerLabels;
  query: QueryLike<T>;
  updateMut: MutationLike<UpdateArgs>;
  inactivateMut: MutationLike<string>;
}) {
  const { data, isPending, isError, refetch } = query;
  const entities = data ?? [];
  const [editingId, setEditingId] = useState<string | null>(null);
  const { confirm: confirmAction, dialog: confirmDialog } = useConfirmAction();

  async function inactivate(entity: T) {
    const ok = await confirmAction({
      title: `Inativar “${entity.name}”?`,
      description: "Deixa de ser sugerido em novos cadastros. Os vínculos existentes são mantidos e você pode reativar depois.",
      confirmLabel: "Inativar",
      variant: "destructive",
    });
    if (!ok) return;
    try {
      await inactivateMut.mutateAsync(entity.id);
      toast.success(labels.inactivatedToast);
    } catch (error) {
      toast.error(getErrorMessage(error, labels.inactivateError));
    }
  }

  async function reactivate(entity: T) {
    const ok = await confirmAction({
      title: `Reativar “${entity.name}”?`,
      description: "Volta a ser sugerido em novos cadastros.",
      confirmLabel: "Reativar",
    });
    if (!ok) return;
    try {
      await updateMut.mutateAsync({ id: entity.id, payload: { status: "active" } });
      toast.success(labels.reactivatedToast);
    } catch (error) {
      toast.error(getErrorMessage(error, labels.reactivateError));
    }
  }

  let items: ReactNode[] = [];
  let emptyState: ReactNode = null;

  if (isPending) {
    items = [<SkeletonRows key="skeleton" />];
  } else if (isError) {
    emptyState = (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <AlertTriangle className="size-7 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">{labels.loadError}</p>
        <Button variant="outline" onClick={() => refetch()}>
          <RotateCw className="size-4" />
          Tentar novamente
        </Button>
      </div>
    );
  } else if (entities.length === 0) {
    emptyState = (
      <p className="py-10 text-center text-sm text-muted-foreground">
        {labels.empty}
      </p>
    );
  } else {
    items = entities.map((entity) =>
      entity.id === editingId ? (
        <RowEditor
          key={entity.id}
          entity={entity}
          labels={labels}
          updateMut={updateMut}
          onCancel={() => setEditingId(null)}
          onSaved={() => setEditingId(null)}
        />
      ) : (
        <Row
          key={entity.id}
          entity={entity}
          labels={labels}
          onEdit={(e) => setEditingId(e.id)}
          onInactivate={inactivate}
          onReactivate={reactivate}
        />
      ),
    );
  }

  return (
    <div>
      {confirmDialog}
      {!isPending && !isError && entities.length > 0 ? (
        <div className="mb-2 px-1 text-xs text-muted-foreground">
          <span>
            {entities.length}{" "}
            {entities.length === 1
              ? "registro cadastrado"
              : "registros cadastrados"}
          </span>
        </div>
      ) : null}

      <ListContainer emptyState={emptyState}>
        {items}
      </ListContainer>
    </div>
  );
}

/**
 * Modal de gestao de um cadastro simples (nome + status): formulario de criacao
 * no topo e a listagem padrao abaixo, com edicao inline na linha e inativar/
 * reativar. Generico — recebe labels e os hooks de dados da feature.
 */
export function EntityManagerDialog<T extends ManagedEntity>({
  open,
  onOpenChange,
  labels,
  storageKey = "entity-manager",
  useList,
  useCreate,
  useUpdate,
  useInactivate,
}: EntityManagerDialogProps<T>) {
  const listQuery = useList();
  const createMut = useCreate();
  const updateMut = useUpdate();
  const inactivateMut = useInactivate();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[85vh] flex-col gap-4 sm:max-w-lg"
        onInteractOutside={(event) => event.preventDefault()}
        expandable
        storageKey={storageKey}
      >
        <DialogHeader className="pr-14">
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>{labels.description}</DialogDescription>
        </DialogHeader>

        <CreateForm
          labels={labels}
          createMut={createMut}
        />

        <div className="min-h-0 flex-1 overflow-y-auto border-t pt-4">
          <EntityList
            labels={labels}
            query={listQuery}
            updateMut={updateMut}
            inactivateMut={inactivateMut}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
