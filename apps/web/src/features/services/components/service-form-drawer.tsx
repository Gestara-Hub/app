"use client";

import type { Service } from "@gestarahub/contracts";
import { Sheet } from "@/components/ui/sheet";
import { ServiceForm } from "./service-form";
import { FormDrawerContent, FormDrawerHeader } from "@/components/shared/form-drawer";

export interface ServiceFormDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  service?: Service;
}

/**
 * Drawer lateral para criação e edição de Serviço no catálogo.
 * Ocupa 100vh de altura com largura sm:max-w-lg,
 * mantendo o contexto de fundo visível com backdrop escuro.
 */
export function ServiceFormDrawer({
  open,
  onOpenChange,
  service,
}: ServiceFormDrawerProps) {
  const isEdit = Boolean(service);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <FormDrawerContent width="lg"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <FormDrawerHeader title={isEdit ? "Editar serviço" : "Novo serviço"} description={isEdit
              ? "Atualize os dados do serviço."
              : "Cadastre um novo serviço no catálogo."} />
        <ServiceForm
          key={service?.id ?? (open ? "open" : "closed")}
          service={service}
          formId="service-form-drawer"
          onSuccess={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </FormDrawerContent>
    </Sheet>
  );
}
