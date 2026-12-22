"use client";

import type { UserView } from "@gestarahub/contracts";
import { Sheet } from "@/components/ui/sheet";
import { UserForm } from "./user-form";
import { FormDrawerContent, FormDrawerHeader } from "@/components/shared/form-drawer";

export interface UserFormDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user?: UserView;
}

/**
 * Drawer lateral para criação e edição de Usuário / Convite de Acesso.
 * Ocupa 100vh de altura com largura sm:max-w-lg,
 * mantendo o contexto de fundo visível com backdrop escuro.
 */
export function UserFormDrawer({ open, onOpenChange, user }: UserFormDrawerProps) {
  const isEdit = Boolean(user);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <FormDrawerContent width="lg"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <FormDrawerHeader title={isEdit ? "Editar usuário" : "Novo usuário"} description={isEdit
              ? "Atualize os dados e o perfil de acesso."
              : "Cadastre quem pode acessar o sistema e o perfil de acesso."} />
        <UserForm
          key={user?.id ?? (open ? "open" : "closed")}
          user={user}
          formId="user-form-drawer"
          onSuccess={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </FormDrawerContent>
    </Sheet>
  );
}
