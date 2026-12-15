"use client";

import { FormProvider } from "react-hook-form";
import { toast } from "sonner";
import { FormFeedback, InputText, TextArea, useActionForm } from "@/components/form";
import { DrawerBody, DrawerFooter, FormDrawer, useDrawerClose } from "@/components/shared/form-drawer";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { teamMessageSchema } from "@/lib/form-schemas";
import { TEAM_MESSAGE_TEMPLATES } from "@/lib/team-message-templates";
import { teamMessageAction, type SpaceFormState } from "./actions";

type Macro = { id: string; title: string; body: string };

/** "Mensagem ao dono": carta da equipe que abre uma conversa do suporte e vai por e-mail. */
export function TeamMessageForm({ spaceId, ownerName, macros }: { spaceId: string; ownerName: string; macros: Macro[] }) {
  return (
    <FormDrawer
      title="Mensagem ao dono"
      description={`Vai por e-mail para ${ownerName}, assinada por você, e abre uma conversa no Suporte.`}
      trigger={<Button>Mensagem ao dono</Button>}
      width="sm:max-w-xl"
    >
      <TeamMessageDrawerForm spaceId={spaceId} macros={macros} />
    </FormDrawer>
  );
}

function TeamMessageDrawerForm({ spaceId, macros }: { spaceId: string; macros: Macro[] }) {
  const close = useDrawerClose();
  const { form, state, pending, submit } = useActionForm<typeof teamMessageSchema, SpaceFormState>({
    schema: teamMessageSchema,
    defaultValues: { spaceId, subject: "", body: "" },
    action: teamMessageAction,
    onSuccess: (result) => {
      if (result.emailed === false) toast.warning("Conversa aberta, mas o e-mail não saiu. O dono vê a mensagem no app.");
      else toast.success("Mensagem enviada.");
      close();
    },
  });

  const applyText = (key: string) => {
    const template = TEAM_MESSAGE_TEMPLATES.find((t) => t.id === key);
    if (template) {
      form.setValue("subject", template.subject, { shouldDirty: true, shouldValidate: true });
      form.setValue("body", template.body, { shouldDirty: true, shouldValidate: true });
      return;
    }
    const macro = macros.find((m) => `macro:${m.id}` === key);
    if (macro) form.setValue("body", macro.body, { shouldDirty: true, shouldValidate: true });
  };

  return (
    <FormProvider {...form}>
      <form onSubmit={submit()} className="flex min-h-0 flex-1 flex-col" noValidate>
        <DrawerBody>
          <Select value="" onValueChange={applyText}>
            <SelectTrigger aria-label="Texto pronto">
              <SelectValue placeholder="Usar um texto pronto" />
            </SelectTrigger>
            <SelectContent>
              {TEAM_MESSAGE_TEMPLATES.map((template) => (
                <SelectItem key={template.id} value={template.id}>
                  {template.title}
                </SelectItem>
              ))}
              {macros.map((macro) => (
                <SelectItem key={macro.id} value={`macro:${macro.id}`}>
                  {macro.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <InputText name="subject" label="Assunto" required maxLength={120} placeholder="Informe o assunto do e-mail" />
          <TextArea
            name="body"
            label="Mensagem"
            required
            rows={12}
            maxLength={4000}
            placeholder="Escreva a mensagem, já com a saudação"
            hint="{nome} vira o primeiro nome do dono e {espaço} o nome do espaço. Linha em branco separa parágrafos; sua assinatura entra no fim."
          />
          <FormFeedback state={state} />
        </DrawerBody>
        <DrawerFooter submitLabel="Enviar" pending={pending} />
      </form>
    </FormProvider>
  );
}
