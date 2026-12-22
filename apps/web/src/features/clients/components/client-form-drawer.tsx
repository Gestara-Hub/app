"use client";

import type { Client } from "@gestarahub/contracts";
import { useModel } from "@/features/auth";
import { Sheet } from "@/components/ui/sheet";
import { ClientForm, type ClientFormFocus } from "./client-form";
import { FormDrawerContent, FormDrawerHeader } from "@/components/shared/form-drawer";

interface ClientFormDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client?: Client;
  /** Abre ja com foco aqui ("Trocar plano" ou "Completar cadastro" da ficha). */
  initialFocus?: ClientFormFocus;
  /** Cadastro novo ja com o nome (vindo da Ajuda). */
  initialName?: string;
}

/**
 * Drawer lateral para criação e edição de Aluno/Cliente.
 * Ocupa 100vh de altura e largura ampla (max-w-2xl a max-w-3xl),
 * mantendo o contexto de fundo visível com backdrop escuro.
 */
export function ClientFormDrawer({
  open,
  onOpenChange,
  client,
  initialFocus,
  initialName,
}: ClientFormDrawerProps) {
  const isClasses = useModel() === "classes";
  const isEdit = Boolean(client);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <FormDrawerContent width="wide"
        onInteractOutside={(event) => event.preventDefault()}
        // Com um alvo pedido, o foco vai para ele (o formulario cuida), nao para o nome.
        onOpenAutoFocus={initialFocus ? (event) => event.preventDefault() : undefined}
      >
        <FormDrawerHeader title={isEdit
              ? isClasses
                ? "Editar aluno"
                : "Editar cliente"
              : isClasses
                ? "Novo aluno"
                : "Novo cliente"} description={isEdit
              ? isClasses
                ? "Atualize os dados do aluno."
                : "Atualize os dados do cliente."
              : isClasses
                ? "Cadastre um novo aluno com plano e responsáveis."
                : "Cadastre um novo cliente."} />
        <ClientForm
          key={`${client?.id ?? (open ? "open" : "closed")}-${initialFocus ?? ""}`}
          client={client}
          initialFocus={initialFocus}
          initialName={client ? undefined : initialName}
          formId="client-form-drawer"
          onSuccess={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </FormDrawerContent>
    </Sheet>
  );
}
