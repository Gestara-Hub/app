"use client";

import { useState } from "react";
import { FormProvider, type DefaultValues, type FieldValues } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { CheckboxField, FormFeedback, InputText, SelectField, TextArea, useActionForm, type ServerAction } from "@/components/form";
import { ConfirmActionDialog } from "@/components/shared/confirm-action-dialog";
import { DrawerBody, DrawerFooter, FormDrawer, useDrawerClose } from "@/components/shared/form-drawer";
import { ListRow } from "@/components/shared/list";
import { Button } from "@/components/ui/button";
import { courtesySchema, forceFreeSchema, graceSchema, reasonOnlySchema, userAccessEmailSchema, userTwoFactorSchema } from "@/lib/form-schemas";
import {
  cancelGatewayClosureAction,
  changeUserAccessEmailAction,
  closeGatewayAccountAction,
  finishSpacePurgeAction,
  blockSpaceForAbuseAction,
  inactivateSpaceAction,
  scheduleAbusePurgeAction,
  purgeSpaceAction,
  reactivateSpaceAction,
  resetUserTwoFactorAction,
} from "./privacy-actions";
import { extendGraceAction, forceFreeAction, grantCourtesyAction, revokeCourtesyAction, type PlanFormState } from "./plan-actions";

/**
 * Cada ação do espaço é uma linha com um botão que abre a gaveta do formulário. O motivo fica
 * registrado e, como mexe em dinheiro ou no acesso do cliente, o envio sempre passa por uma
 * confirmação. Os campos validam no navegador (React Hook Form + Zod) antes da confirmação;
 * a action valida de novo.
 */
export function ActionRow<S extends z.ZodType<FieldValues, FieldValues>>({
  title,
  description,
  buttonLabel,
  spaceId,
  action,
  schema,
  defaultValues,
  confirmText,
  submitLabel,
  destructive,
  children,
}: {
  title: string;
  description: string;
  buttonLabel: string;
  spaceId: string;
  action: ServerAction<PlanFormState>;
  schema: S;
  defaultValues?: Record<string, unknown>;
  confirmText: string;
  submitLabel: string;
  destructive?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <ListRow
      actions={
        <FormDrawer
          title={title}
          description={description}
          trigger={
            <Button variant="outline" className={destructive ? "text-destructive hover:text-destructive" : undefined}>
              {buttonLabel}
            </Button>
          }
        >
          <ActionDrawerForm
            spaceId={spaceId}
            action={action}
            schema={schema}
            defaultValues={defaultValues}
            confirmText={confirmText}
            confirmTitle={title}
            submitLabel={submitLabel}
            destructive={destructive}
          >
            {children}
          </ActionDrawerForm>
        </FormDrawer>
      }
    >
      <p className="font-medium">{title}</p>
      <p className="min-w-0 break-words text-sm text-muted-foreground">{description}</p>
    </ListRow>
  );
}

/** So o botao com a gaveta, para uma linha de outra lista (tela Seguranca). */
export function BlockSpaceForAbuseButton({ spaceId }: { spaceId: string }) {
  return (
    <FormDrawer
      title="Bloquear por abuso"
      description="Inativa o espaço, tira todos de todos os aparelhos, cancela convites e impede que essas pessoas criem outro espaço com o mesmo e-mail."
      trigger={
        <Button variant="outline" className="text-destructive hover:text-destructive">
          Bloquear
        </Button>
      }
    >
      <ActionDrawerForm
        spaceId={spaceId}
        action={blockSpaceForAbuseAction}
        schema={reasonOnlySchema}
        confirmText="Todas as pessoas deste espaço saem agora de todos os aparelhos e não entram mais. Os dados ficam guardados até você excluir."
        confirmTitle="Bloquear por abuso"
        submitLabel="Bloquear por abuso"
        destructive
      />
    </FormDrawer>
  );
}

function ActionDrawerForm<S extends z.ZodType<FieldValues, FieldValues>>({
  spaceId,
  action,
  schema,
  defaultValues,
  confirmText,
  confirmTitle,
  submitLabel,
  destructive,
  children,
}: {
  spaceId: string;
  action: ServerAction<PlanFormState>;
  schema: S;
  defaultValues?: Record<string, unknown>;
  confirmText: string;
  confirmTitle: string;
  submitLabel: string;
  destructive?: boolean;
  children?: React.ReactNode;
}) {
  const close = useDrawerClose();
  const [confirming, setConfirming] = useState(false);
  const { form, state, pending, submit } = useActionForm<S, PlanFormState>({
    schema,
    defaultValues: { spaceId, reason: "", ...defaultValues } as DefaultValues<z.input<S>>,
    action,
    onSuccess: (result) => {
      toast.success(result.message ?? "Pronto.");
      close();
    },
  });
  const send = submit();
  return (
    <FormProvider {...form}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          // Valida os campos e só então pede a confirmação.
          void form.handleSubmit(() => setConfirming(true))(event);
        }}
        className="flex min-h-0 flex-1 flex-col"
        noValidate
      >
        <DrawerBody>
          {children}
          <TextArea name="reason" label="Motivo (fica registrado)" required rows={3} maxLength={300} />
          <FormFeedback state={state} />
        </DrawerBody>
        <DrawerFooter submitLabel={submitLabel} pendingLabel="Aplicando..." pending={pending} />
      </form>
      <ConfirmActionDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={confirmTitle}
        description={confirmText}
        confirmLabel={submitLabel}
        variant={destructive ? "destructive" : "default"}
        isPending={pending}
        onConfirm={async () => {
          setConfirming(false);
          await send();
        }}
      />
    </FormProvider>
  );
}

export function CourtesyForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Dar cortesia"
      buttonLabel="Dar cortesia"
      description="Plano pago de graça por um tempo. No fim, volta ao Grátis sozinho e o dono é avisado no histórico do plano."
      spaceId={spaceId}
      action={grantCourtesyAction}
      schema={courtesySchema}
      defaultValues={{ tier: "pro", days: 30 }}
      confirmText="O espaço ganha o plano escolhido sem cobrança e volta ao Grátis no dia seguinte ao fim. O dono vê isso no histórico do plano."
      submitLabel="Confirmar cortesia"
    >
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          name="tier"
          label="Plano"
          options={[
            ["pro", "Profissional"],
            ["scale", "Expansão"],
          ]}
        />
        <InputText name="days" label="Dias" required type="number" min={1} max={365} />
      </div>
    </ActionRow>
  );
}

export function RevokeCourtesyForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Encerrar a cortesia agora"
      buttonLabel="Encerrar cortesia"
      description="O espaço volta ao Grátis na hora."
      spaceId={spaceId}
      action={revokeCourtesyAction}
      schema={reasonOnlySchema}
      confirmText="O espaço perde o plano pago agora. Os dados ficam guardados."
      submitLabel="Encerrar cortesia"
      destructive
    />
  );
}

export function GraceForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Dar mais dias para pagar"
      buttonLabel="Dar mais dias"
      description="Para renovação atrasada por problema nosso (Pix fora do ar, por exemplo). A nova data vale a partir de hoje."
      spaceId={spaceId}
      action={extendGraceAction}
      schema={graceSchema}
      defaultValues={{ days: 5 }}
      confirmText="A data da renovação passa a ser hoje mais os dias escolhidos, e o espaço segue com o plano até lá."
      submitLabel="Confirmar"
    >
      <InputText name="days" label="Dias (1 a 30)" required type="number" min={1} max={30} inputClassName="w-28" />
    </ActionRow>
  );
}

export function ForceFreeForm({ spaceId, needsPartnerCheck }: { spaceId: string; needsPartnerCheck: boolean }) {
  return (
    <ActionRow
      title="Voltar ao Grátis agora"
      buttonLabel="Voltar ao Grátis"
      description="Para abuso ou pedido do cliente fora do aplicativo. Não cancela a cobrança no parceiro de pagamentos."
      spaceId={spaceId}
      action={forceFreeAction}
      schema={forceFreeSchema(needsPartnerCheck)}
      defaultValues={{ partnerCanceled: false }}
      confirmText="O espaço perde o plano pago agora. Os dados ficam guardados."
      submitLabel="Voltar ao Grátis"
      destructive
    >
      {needsPartnerCheck ? <CheckboxField name="partnerCanceled" label="Já cancelei a assinatura deste espaço no parceiro de pagamentos." /> : null}
    </ActionRow>
  );
}

export function InactivateSpaceForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Inativar o espaço"
      buttonLabel="Inativar"
      description="Ninguém do espaço entra mais e as rotinas diárias pulam o espaço. Nada é apagado; dá para reativar."
      spaceId={spaceId}
      action={inactivateSpaceAction}
      schema={reasonOnlySchema}
      confirmText="Todas as pessoas deste espaço perdem o acesso agora, inclusive quem está logado. Os dados ficam guardados."
      submitLabel="Inativar espaço"
      destructive
    />
  );
}

export function ReactivateSpaceForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Reativar o espaço"
      buttonLabel="Reativar"
      description="Devolve o acesso a todos do espaço. Nada foi apagado."
      spaceId={spaceId}
      action={reactivateSpaceAction}
      schema={reasonOnlySchema}
      confirmText="As pessoas do espaço voltam a entrar e as rotinas diárias voltam a rodar."
      submitLabel="Reativar espaço"
    />
  );
}

/** Bloquear por abuso (22/12/2026, migracao 137). */
export function BlockSpaceForAbuseForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Bloquear por abuso"
      buttonLabel="Bloquear"
      description="Para uso indevido, como testes de invasão ou cadastro falso. Inativa o espaço, tira todos de todos os aparelhos, cancela convites e impede que essas pessoas criem outro espaço com o mesmo e-mail."
      spaceId={spaceId}
      action={blockSpaceForAbuseAction}
      schema={reasonOnlySchema}
      confirmText="Todas as pessoas deste espaço saem agora de todos os aparelhos e não entram mais. Os dados ficam guardados até você excluir."
      submitLabel="Bloquear por abuso"
      destructive
    />
  );
}

/** Agenda a exclusao de vez do espaco bloqueado por abuso (7 dias para guardar a prova). */
export function ScheduleAbusePurgeForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Excluir o espaço bloqueado"
      buttonLabel="Agendar exclusão"
      description='Espera 7 dias para guardar a Auditoria como prova; depois aparece "Excluir de vez". O dono não consegue desfazer.'
      spaceId={spaceId}
      action={scheduleAbusePurgeAction}
      schema={reasonOnlySchema}
      confirmText="Daqui a 7 dias o espaço pode ser excluído de vez. Até lá, reativar o espaço cancela a exclusão."
      submitLabel="Agendar exclusão"
      destructive
    />
  );
}

/** "Excluir de vez" (doc product/24 §8.3): depois dos 30 dias da exclusao agendada pelo dono ou dos 7 do bloqueio por abuso. */
export function PurgeSpaceForm({ spaceId, spaceName, abuse = false }: { spaceId: string; spaceName: string; abuse?: boolean }) {
  return (
    <ActionRow
      title="Excluir o espaço de vez"
      buttonLabel="Excluir de vez"
      description={`${abuse ? "Os 7 dias do bloqueio por abuso passaram." : "Os 30 dias para o dono desfazer passaram."} Apaga a operação, os arquivos e os logins sem outro espaço; cobranças, pagamentos, lançamentos e aceites ficam sem nome, pelo prazo da lei.`}
      spaceId={spaceId}
      action={purgeSpaceAction}
      schema={reasonOnlySchema}
      confirmText={`Não tem volta. ${spaceName} deixa de existir: alunos, turmas, chamadas, documentos e arquivos são apagados, e os logins sem outro espaço são excluídos.`}
      submitLabel="Excluir de vez"
      destructive
    />
  );
}

/** Repete os arquivos e os logins quando algo falhou no "Excluir de vez". */
export function FinishSpacePurgeForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Terminar a exclusão"
      buttonLabel="Terminar"
      description="O espaço já foi excluído de vez. Apaga de novo os arquivos e os logins que ficaram."
      spaceId={spaceId}
      action={finishSpacePurgeAction}
      schema={reasonOnlySchema}
      confirmText="Apaga os arquivos que sobraram e os logins sem outro espaço."
      submitLabel="Terminar a exclusão"
      destructive
    />
  );
}

/** Reiniciar o 2FA de uma pessoa do espaco: escolhe a pessoa, diz o motivo e confirma. */
export function ResetUserTwoFactorForm({ spaceId, users }: { spaceId: string; users: { id: string; label: string }[] }) {
  return (
    <ActionRow
      title="Reiniciar a verificação em duas etapas de uma pessoa"
      buttonLabel="Reiniciar"
      description="Para quem perdeu o aplicativo e não guardou os códigos de recuperação. Confirme quem é a pessoa por fora do sistema antes (por exemplo, pela conversa do Fale com a gente)."
      spaceId={spaceId}
      action={resetUserTwoFactorAction}
      schema={userTwoFactorSchema}
      defaultValues={{ userId: "" }}
      confirmText="Remove o aplicativo e o código por e-mail da pessoa, os dispositivos lembrados e os códigos de recuperação. No próximo acesso ela entra só com a senha e a pessoa recebe um aviso por e-mail."
      submitLabel="Reiniciar verificação"
      destructive
    >
      <SelectField name="userId" label="Pessoa" required options={[["", "Escolha a pessoa..."], ...users.map((u) => [u.id, u.label] as const)]} />
    </ActionRow>
  );
}

/** Trocar o e-mail de acesso de quem perdeu o acesso ao e-mail (ex.: o Gmail): pessoa, e-mail novo e motivo. */
export function ChangeUserAccessEmailForm({ spaceId, users }: { spaceId: string; users: { id: string; label: string }[] }) {
  return (
    <ActionRow
      title="Trocar o e-mail de acesso de uma pessoa"
      buttonLabel="Trocar e-mail"
      description="Para quem perdeu o acesso ao e-mail (por exemplo, o Gmail) e não consegue trocar sozinha. Confirme quem é a pessoa por fora do sistema antes."
      spaceId={spaceId}
      action={changeUserAccessEmailAction}
      schema={userAccessEmailSchema}
      defaultValues={{ userId: "", newEmail: "" }}
      confirmText="Troca o e-mail de acesso, tira o login pelo Google antigo e encerra as sessões abertas. O e-mail novo recebe um link para criar a senha (24 horas) e o antigo recebe um aviso."
      submitLabel="Trocar e-mail"
      destructive
    >
      <SelectField name="userId" label="Pessoa" required options={[["", "Escolha a pessoa..."], ...users.map((u) => [u.id, u.label] as const)]} />
      <InputText name="newEmail" label="Novo e-mail de acesso" type="email" required />
    </ActionRow>
  );
}

/** Encerramento pedido pelo dono (Zona de perigo): a equipe encerra no Asaas e marca aqui. */
export function CloseGatewayAccountForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Marcar a conta como encerrada"
      buttonLabel="Marcar encerrada"
      description="Depois de encerrar a subconta no painel do Asaas. Apaga a chave da subconta e deixa a cobrança online desligada."
      spaceId={spaceId}
      action={closeGatewayAccountAction}
      schema={reasonOnlySchema}
      confirmText="Confira no Asaas que a subconta já foi encerrada. O espaço não recebe mais online por ela."
      submitLabel="Marcar encerrada"
      destructive
    />
  );
}

export function CancelGatewayClosureForm({ spaceId }: { spaceId: string }) {
  return (
    <ActionRow
      title="Cancelar o pedido de encerramento"
      buttonLabel="Cancelar pedido"
      description="Quando o dono desistiu pelo suporte ou o pedido foi engano. A cobrança online segue desligada até o dono ligar."
      spaceId={spaceId}
      action={cancelGatewayClosureAction}
      schema={reasonOnlySchema}
      confirmText="O pedido sai da lista e o dono volta a poder ligar a cobrança online."
      submitLabel="Cancelar pedido"
    />
  );
}
