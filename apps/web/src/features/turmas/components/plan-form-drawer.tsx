"use client";

import type { Plan } from "@gestarahub/contracts";
import { Sheet } from "@/components/ui/sheet";
import { PlanForm } from "./plan-form";
import { FormDrawerContent, FormDrawerHeader } from "@/components/shared/form-drawer";

export interface PlanFormDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan?: Plan;
}

/**
 * Drawer lateral para criação e edição de Planos de Mensalidade.
 * Ocupa 100vh de altura com largura sm:max-w-lg,
 * mantendo o contexto de fundo visível com backdrop escuro.
 */
export function PlanFormDrawer({
  open,
  onOpenChange,
  plan,
}: PlanFormDrawerProps) {
  const isEdit = Boolean(plan);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <FormDrawerContent width="lg"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <FormDrawerHeader title={isEdit ? "Editar plano" : "Novo plano"} description={isEdit
              ? "Altere o nome, a periodicidade ou o valor."
              : "Será usado para cobrar as mensalidades nas turmas."} />
        <PlanForm
          key={plan?.id ?? (open ? "open" : "closed")}
          plan={plan}
          formId="plan-form-drawer"
          onSuccess={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </FormDrawerContent>
    </Sheet>
  );
}
