"use client";

import { useMemo } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { toast } from "sonner";
import {
  fillTeamMessagePlaceholders,
  renderSupportConversationEmail,
  renderTeamMessageEmail,
  type EmailIconState,
} from "@gestarahub/core/email-layouts";
import { FormFeedback, InputText, TextArea, useActionForm } from "@/components/form";
import { DrawerBody, DrawerFooter, useDrawerClose } from "@/components/shared/form-drawer";
import { macroSchema } from "@/lib/form-schemas";
import { saveReadyTextAction, type ReadyTextFormState } from "./actions";

export type ReadyTextKind = "support_reply" | "team_message";
export interface ReadyText {
  id: string;
  kind: ReadyTextKind;
  title: string;
  subject: string | null;
  body: string;
  isDefault: boolean;
}

/** Dados de exemplo da prévia: o envio troca pelos de cada espaço. */
const SAMPLE = { firstName: "Ana", spaceName: "Studio Exemplo", senderName: "Equipe", protocol: "GH-1042" };

export const PLACEHOLDER_HINT = "{nome} vira o primeiro nome e {espaço} o nome do espaço. Linha em branco separa parágrafos.";

/** Prévia do e-mail como sai, com dados de exemplo (só leitura). */
export function ReadyTextPreview({
  kind,
  subject,
  body,
  icon,
  senderName = SAMPLE.senderName,
}: {
  kind: ReadyTextKind;
  subject: string;
  body: string;
  icon: EmailIconState;
  senderName?: string;
}) {
  const html = useMemo(() => {
    const values = { firstName: SAMPLE.firstName, spaceName: SAMPLE.spaceName };
    const filledBody = fillTeamMessagePlaceholders(body || "Escreva o texto para ver a prévia.", values);
    const filledSubject = fillTeamMessagePlaceholders(subject || "Assunto", values);
    return kind === "team_message"
      ? renderTeamMessageEmail({ subject: filledSubject, body: filledBody, senderName, protocol: SAMPLE.protocol, supportUrl: "https://gestarahub.com.br/dashboard?support=1", icon })
      : renderSupportConversationEmail({
          firstName: SAMPLE.firstName,
          protocol: SAMPLE.protocol,
          threadSubject: "Assunto da conversa",
          replyBody: filledBody,
          supportUrl: "https://gestarahub.com.br/dashboard?support=1",
          icon,
        });
  }, [kind, subject, body, icon, senderName]);
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <p className="text-xs text-muted-foreground">Prévia com dados de exemplo ({SAMPLE.firstName}, {SAMPLE.spaceName})</p>
      <iframe title="Prévia do e-mail" srcDoc={html} sandbox="" className="h-[32rem] w-full rounded-lg border bg-white lg:h-full lg:min-h-[32rem]" />
    </div>
  );
}

/** Formulário do texto pronto (criar ou editar um texto da equipe), com a prévia ao lado. */
export function ReadyTextForm({ kind, text, icon }: { kind: ReadyTextKind; text?: ReadyText; icon: EmailIconState }) {
  const close = useDrawerClose();
  const { form, state, pending, submit } = useActionForm<typeof macroSchema, ReadyTextFormState>({
    schema: macroSchema,
    defaultValues: { id: text?.id, kind, title: text?.title ?? "", subject: text?.subject ?? "", body: text?.body ?? "" },
    action: saveReadyTextAction,
    resetOnSuccess: !text,
    onSuccess: () => {
      toast.success(text ? "Texto salvo." : "Texto adicionado.");
      close();
    },
  });
  const subject = useWatch({ control: form.control, name: "subject" }) ?? "";
  const body = useWatch({ control: form.control, name: "body" }) ?? "";
  return (
    <FormProvider {...form}>
      <form onSubmit={submit()} className="flex min-h-0 flex-1 flex-col" noValidate>
        <DrawerBody>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <input type="hidden" {...form.register("kind")} />
              <InputText name="title" label="Título" required maxLength={80} placeholder="Informe o título" hint="Só a equipe vê. É o nome na lista de textos." />
              {kind === "team_message" ? <InputText name="subject" label="Assunto" required maxLength={120} placeholder="Informe o assunto do e-mail" /> : null}
              <TextArea
                name="body"
                label="Texto"
                required
                rows={14}
                maxLength={4000}
                placeholder={kind === "team_message" ? "Escreva a mensagem, já com a saudação" : "Escreva a resposta"}
                hint={kind === "team_message" ? `${PLACEHOLDER_HINT} A assinatura de quem envia entra no fim.` : PLACEHOLDER_HINT}
              />
              <FormFeedback state={state} />
            </div>
            <ReadyTextPreview kind={kind} subject={subject} body={body} icon={icon} />
          </div>
        </DrawerBody>
        <DrawerFooter submitLabel={text ? "Salvar" : "Adicionar"} pending={pending} />
      </form>
    </FormProvider>
  );
}
