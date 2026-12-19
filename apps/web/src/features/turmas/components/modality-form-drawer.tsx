"use client";

import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { Category } from "@gestarahub/contracts";
import { useModalityVocabulary, useOrganization } from "@/features/settings";
import { ModalityForm } from "./modality-form";
import { FormDrawerContent, FormDrawerHeader } from "@/components/shared/form-drawer";

interface ModalityFormDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  modality?: Category;
}

/**
 * Opção 1: Drawer lateral largo (slide-over pela direita).
 * Ocupa 100vh de altura, garantindo espaço vertical amplo sem espremer o conteúdo,
 * com largura expandida (max-w-2xl a max-w-3xl) e mantendo a tela anterior visível ao fundo.
 */
export function ModalityFormDrawer({
  open,
  onOpenChange,
  modality,
}: ModalityFormDrawerProps) {
  const isEdit = Boolean(modality);
  const vocabulary = useModalityVocabulary(modality);
  const { isPending: segmentPending } = useOrganization();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <FormDrawerContent width="wide"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <FormDrawerHeader title={isEdit ? "Editar modalidade" : "Nova modalidade"} description={isEdit
              ? `Configure o nome, a ${vocabulary.trackTitle.toLowerCase()} e a disponibilidade.`
              : `Configure a modalidade e, se quiser, a ${vocabulary.trackTitle.toLowerCase()}.`} />

        {!isEdit && segmentPending ? (
          <div className="space-y-3 p-6 flex-1">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : (
          <ModalityForm
            key={modality?.id ?? "nova-drawer"}
            modality={modality}
            formId="modality-form-drawer"
            onSuccess={() => onOpenChange(false)}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </FormDrawerContent>
    </Sheet>
  );
}
