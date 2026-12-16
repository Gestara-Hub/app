"use client";

import { useState } from "react";
import { ACTIVATION_STEPS, ACTIVATION_STEP_LABEL, activationEmail, type ActivationStep } from "@gestarahub/core/activation-emails";
import { renderTeamMessageEmail, type EmailIconState } from "@gestarahub/core/email-layouts";
import { supportLinkUrl } from "@gestarahub/core/support-link";
import { DrawerBody, FormDrawer } from "@/components/shared/form-drawer";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** "Ver os textos": cada e-mail automatico como sai, com dados de exemplo. */
export function ActivationPreviews({ senderName, appUrl, icon }: { senderName: string; appUrl: string; icon: EmailIconState }) {
  const [value, setValue] = useState<ActivationStep>("start");
  const email = activationEmail(value, { firstName: "Ana", spaceName: "Studio Exemplo", senderName });
  const html = renderTeamMessageEmail({
    subject: email.subject,
    body: email.body,
    senderName,
    supportUrl: supportLinkUrl(appUrl),
    action: email.action ? { label: email.action.label, url: `${appUrl}${email.action.path}` } : undefined,
    unsubscribeUrl: `${appUrl}/p/dicas/exemplo`,
    icon,
  });
  return (
    <FormDrawer
      title="Textos dos e-mails automáticos"
      description="Com dados de exemplo. Assina quem ligar os envios."
      width="sm:max-w-2xl"
      trigger={
        <Button type="button" variant="outline">
          Ver os textos
        </Button>
      }
    >
      <DrawerBody>
        <Select value={value} onValueChange={(next) => setValue(next as ActivationStep)}>
          <SelectTrigger className="w-full" aria-label="E-mail">
            <SelectValue>{ACTIVATION_STEP_LABEL[value]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {ACTIVATION_STEPS.map((step) => (
              <SelectItem key={step} value={step}>
                {ACTIVATION_STEP_LABEL[step]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="break-words text-sm">
          <span className="text-muted-foreground">Assunto: </span>
          {email.subject}
        </p>
        <iframe title="Prévia do e-mail" srcDoc={html} sandbox="" className="h-[40rem] w-full rounded-lg border bg-white" />
      </DrawerBody>
    </FormDrawer>
  );
}
