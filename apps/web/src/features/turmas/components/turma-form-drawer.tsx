"use client";

import { useTeamWords } from "@/features/settings";
import type { ClassGroupView } from "@gestarahub/contracts";
import { Sheet } from "@/components/ui/sheet";
import { TurmaForm } from "./turma-form";
import { FormDrawerContent, FormDrawerHeader } from "@/components/shared/form-drawer";

interface TurmaFormDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  turma?: ClassGroupView;
  /** Duplicar: nova turma preenchida com esta (sem alunos, aulas nem cobranças). */
  template?: ClassGroupView;
  /** Cobrança travada na edição: "Duplicar turma" abre a cópia. */
  onDuplicate?: (turma: ClassGroupView) => void;
  onCreated?: (created: ClassGroupView) => void;
  /** Turma nova ja com o nome (vindo da Ajuda). */
  initialName?: string;
}

/**
 * Drawer lateral para criação e edição de Turma.
 * Ocupa 100vh de altura e largura ampla (max-w-2xl a max-w-3xl),
 * mantendo o contexto de fundo visível com backdrop escuro.
 */
export function TurmaFormDrawer({
  open,
  onOpenChange,
  turma,
  template,
  onDuplicate,
  onCreated,
  initialName,
}: TurmaFormDrawerProps) {
  const team = useTeamWords();
  const isEdit = Boolean(turma);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <FormDrawerContent width="wide"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <FormDrawerHeader title={isEdit ? "Editar turma" : template ? "Duplicar turma" : "Nova turma"} description={isEdit
              ? `Atualize os dados, o ${team.lower} e os encontros da turma.`
              : template
                ? "Nova turma com os dados desta, sem alunos nem aulas. Ajuste o que precisar."
                : `Cadastre uma turma, o ${team.lower} e os encontros recorrentes.`} />
        <TurmaForm
          key={turma?.id ?? (template ? `copy-${template.id}` : open ? "open" : "closed")}
          turma={turma}
          template={template}
          initialName={turma || template ? undefined : initialName}
          onDuplicate={turma && onDuplicate ? () => onDuplicate(turma) : undefined}
          formId="turma-form-drawer"
          onSuccess={(created) => {
            onOpenChange(false);
            if (!isEdit && created && onCreated) {
              onCreated(created);
            }
          }}
          onCancel={() => onOpenChange(false)}
        />
      </FormDrawerContent>
    </Sheet>
  );
}
