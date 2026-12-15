"use client";

import { FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { UserView } from "@gestarahub/contracts";
import { DialogFormFooter, InputText } from "@/components/form";
import { DialogBody } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { handleFormApiError } from "@/lib/form-errors";
import { toast } from "@/lib/toast";
import { useDialogPresence } from "@/lib/use-dialog-presence";
import { useRetainedValue } from "@/lib/use-retained-value";
import { useReplaceUserEmail } from "../hooks/use-users";

/**
 * "Trocar e-mail" (12/12/2026): para quem perdeu o acesso ao e-mail de uma
 * conta ja ativada. O e-mail de acesso nao muda; o acesso antigo e inativado e
 * o e-mail novo recebe um convite com o mesmo perfil e profissional
 * (replaceUserEmailAction). Doc technical/17.
 */

const schema = z.object({
  email: z.string().trim().min(1, "Informe o e-mail novo.").email("Informe um e-mail válido."),
});

type Values = z.infer<typeof schema>;

function ChangeUserEmailForm({ user, onDone }: { user: UserView; onDone: () => void }) {
  const replaceMut = useReplaceUserEmail();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { email: "" },
  });
  const pending = replaceMut.isPending;
  const firstName = user.name.trim().split(/\s+/)[0] || user.name;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const created = await replaceMut.mutateAsync({ id: user.id, email: values.email });
      if (created.inviteSent) {
        toast.success(`E-mail trocado. O convite foi para ${created.email}.`);
      } else {
        toast.warning(
          `E-mail trocado, mas o convite não saiu${created.inviteError ? `: ${created.inviteError}` : "."} Use Reenviar convite.`,
        );
      }
      onDone();
    } catch (error) {
      handleFormApiError(error, form, "Não foi possível trocar o e-mail.");
    }
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <DialogBody className="space-y-4">
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <p className="text-xs text-muted-foreground">E-mail atual</p>
            <p className="break-all font-medium">{user.email}</p>
          </div>
          <InputText<Values>
            name="email"
            type="email"
            label="E-mail novo"
            placeholder="email@dominio.com"
            required
            disabled={pending}
          />
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>O acesso atual de {firstName} é inativado.</li>
            <li>O e-mail novo recebe um convite para criar a senha.</li>
            {user.professional ? (
              <li>Turmas e aulas de {user.professional.name} seguem iguais.</li>
            ) : null}
            <li>O histórico do acesso antigo fica na Auditoria.</li>
          </ul>
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
            Antes, confirme o e-mail novo com {firstName}, pessoalmente ou por telefone.
          </p>
        </DialogBody>
        <DialogFormFooter
          isPending={pending}
          createLabel="Trocar e-mail"
          onCancel={onDone}
          className="shrink-0 border-t border-border/40 bg-background p-6 pt-4"
        />
      </form>
    </FormProvider>
  );
}

export function ChangeUserEmailDrawer({
  user,
  onOpenChange,
}: {
  user: UserView | null;
  onOpenChange: (open: boolean) => void;
}) {
  const open = user !== null;
  const present = useDialogPresence(open);
  // Conteudo com o ultimo usuario: nao some durante a animacao de saida.
  const shown = useRetainedValue(user);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-md"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <SheetHeader className="shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left">
          <SheetTitle className="text-lg font-semibold text-foreground">Trocar e-mail</SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">
            Para quem perdeu o acesso ao e-mail.
          </SheetDescription>
        </SheetHeader>
        {present && shown ? (
          <ChangeUserEmailForm key={shown.id} user={shown} onDone={() => onOpenChange(false)} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
