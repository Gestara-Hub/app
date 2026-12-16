"use client";

import { FormProvider } from "react-hook-form";
import { toast } from "sonner";
import { CheckboxGroupField, FormFeedback, InputText, TextArea, useActionForm } from "@/components/form";
import { DrawerBody, DrawerFooter, FormDrawer, useDrawerClose } from "@/components/shared/form-drawer";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { teamMessageSchema } from "@/lib/form-schemas";
import { teamMessageAction, type SpaceFormState } from "./actions";

type Macro = { id: string; title: string; subject: string | null; body: string };

type Recipient = { userId: string; name: string; profile: "owner" | "manager" };

const PROFILE_LABEL = { owner: "Dono", manager: "Gerente" } as const;

/**
 * "Nova mensagem": carta da equipe que abre uma conversa do suporte e vai por
 * e-mail. O dono ja vem marcado; "Para" so aparece quando ha mais alguem.
 */
export function TeamMessageForm({ spaceId, recipients, macros }: { spaceId: string; recipients: Recipient[]; macros: Macro[] }) {
  return (
    <FormDrawer
      title="Nova mensagem"
      description={
        recipients.length > 1
          ? "Vai por e-mail, assinada por você, e abre uma conversa no Suporte."
          : `Vai por e-mail para ${recipients[0]?.name ?? "o dono"}, assinada por você, e abre uma conversa no Suporte.`
      }
      trigger={<Button>Nova mensagem</Button>}
      width="sm:max-w-xl"
    >
      <TeamMessageDrawerForm spaceId={spaceId} recipients={recipients} macros={macros} />
    </FormDrawer>
  );
}

function TeamMessageDrawerForm({ spaceId, recipients, macros }: { spaceId: string; recipients: Recipient[]; macros: Macro[] }) {
  const close = useDrawerClose();
  const { form, state, pending, submit } = useActionForm<typeof teamMessageSchema, SpaceFormState>({
    schema: teamMessageSchema,
    defaultValues: { spaceId, userIds: recipients.slice(0, 1).map((r) => r.userId), subject: "", body: "" },
    action: teamMessageAction,
    onSuccess: (result) => {
      if (result.notEmailed?.length) toast.warning(`Conversa aberta, mas o e-mail não saiu para ${result.notEmailed.join(", ")}. A mensagem aparece no app.`);
      else toast.success((result.sent ?? 1) > 1 ? `Mensagem enviada para ${result.sent} pessoas.` : "Mensagem enviada.");
      close();
    },
  });

  const applyText = (id: string) => {
    const text = macros.find((m) => m.id === id);
    if (!text) return;
    if (text.subject) form.setValue("subject", text.subject, { shouldDirty: true, shouldValidate: true });
    form.setValue("body", text.body, { shouldDirty: true, shouldValidate: true });
  };

  return (
    <FormProvider {...form}>
      <form onSubmit={submit()} className="flex min-h-0 flex-1 flex-col" noValidate>
        <DrawerBody>
          {recipients.length > 1 ? (
            <div className="space-y-2">
              <p aria-hidden className="text-sm font-medium">
                Para<span className="text-destructive">*</span>
              </p>
              <CheckboxGroupField name="userIds" legend="Para" options={recipients.map((r) => [r.userId, `${r.name} · ${PROFILE_LABEL[r.profile]}`] as const)} />
              <p className="text-xs text-muted-foreground">Cada pessoa tem a própria conversa e não vê a da outra.</p>
            </div>
          ) : null}
          {macros.length > 0 ? (
          <Select value="" onValueChange={applyText}>
            <SelectTrigger aria-label="Texto pronto">
              <SelectValue placeholder="Usar um texto pronto" />
            </SelectTrigger>
            <SelectContent>
              {macros.map((macro) => (
                <SelectItem key={macro.id} value={macro.id}>
                  {macro.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          ) : null}
          <InputText name="subject" label="Assunto" required maxLength={120} placeholder="Informe o assunto do e-mail" />
          <TextArea
            name="body"
            label="Mensagem"
            required
            rows={12}
            maxLength={4000}
            placeholder="Escreva a mensagem, já com a saudação"
            hint="{nome} vira o primeiro nome de quem recebe e {espaço} o nome do espaço. Linha em branco separa parágrafos; sua assinatura entra no fim."
          />
          <FormFeedback state={state} />
        </DrawerBody>
        <DrawerFooter submitLabel="Enviar" pending={pending} />
      </form>
    </FormProvider>
  );
}
