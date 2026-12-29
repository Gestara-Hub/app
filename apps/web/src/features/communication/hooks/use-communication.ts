"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import type {
  ConnectOfficialWhatsAppPayload,
  Id,
  MessageLog,
  MessageLogFilter,
  MessageTrigger,
  SendMessagePayload,
  UpdateConnectionSettingsPayload,
  UpdateTemplatePayload,
} from "@gestarahub/contracts";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { queryKeys } from "@/lib/queryKeys";
import { fillMessage, openWhatsApp, whatsappLink, whatsappNumber } from "@/lib/whatsapp";
import { billingService } from "@/services/billing";
import { clientsService } from "@/services/clients";
import { communicationService, messageDeliveryStatus, messageLogGroupsPage, messageLogsPage } from "@/services/communication";
import { assistedSendResolves, messageFailureText } from "@/lib/whatsapp/meta-error-text";
import { studentSummaryService } from "@/services/clients/studentSummaryService";
import { turmasService } from "@/services/classes";
import { useOrganization } from "@/features/settings";
import { confirmOfficialSend } from "../components/whatsapp-confirm-host";
import { ABSENCE_STREAK, messageSuggestions } from "../message-suggestions";
import { dateInSpace } from "@gestarahub/core/date";

function useInvalidateCommunication() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: queryKeys.communication.all });
    // Ultimas mensagens na ficha do aluno.
    qc.invalidateQueries({ queryKey: queryKeys.clients.summaries });
    qc.invalidateQueries({ queryKey: queryKeys.unit.detail });
    qc.invalidateQueries({ queryKey: queryKeys.organization.detail });
  };
}

export function useWhatsAppConnection(enabled = true) {
  return useQuery({
    queryKey: queryKeys.communication.session,
    queryFn: () => communicationService.getConnection(),
    enabled,
  });
}

export function useConnectOfficialWhatsApp() {
  const invalidate = useInvalidateCommunication();
  return useMutation({
    mutationFn: (payload?: ConnectOfficialWhatsAppPayload) =>
      communicationService.connectOfficial(payload),
    onSuccess: invalidate,
  });
}

/** Botao "Atualizar" da situacao na Meta (doc technical/07 §1.6). */
export function useRefreshMetaHealth() {
  const invalidate = useInvalidateCommunication();
  return useMutation({ mutationFn: () => communicationService.refreshMetaHealth(), onSuccess: invalidate });
}

export function useDisconnectOfficialWhatsApp() {
  const invalidate = useInvalidateCommunication();
  return useMutation({ mutationFn: () => communicationService.disconnectOfficial(), onSuccess: invalidate });
}

export function useUpdateConnectionSettings() {
  const invalidate = useInvalidateCommunication();
  return useMutation({
    mutationFn: (payload: UpdateConnectionSettingsPayload) => communicationService.updateConnectionSettings(payload),
    onSuccess: invalidate,
  });
}

export function useMessageTemplates() {
  return useQuery({
    queryKey: queryKeys.communication.templates,
    queryFn: () => communicationService.listTemplates(),
  });
}

export function useUpdateTemplate() {
  const invalidate = useInvalidateCommunication();
  return useMutation({
    mutationFn: (payload: UpdateTemplatePayload) => communicationService.updateTemplate(payload),
    onSuccess: invalidate,
  });
}

export function useMessageLogs(
  filter?: {
    trigger?: string;
    status?: string;
    search?: string;
    clientId?: Id;
    dateFrom?: string;
    dateTo?: string;
  },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.communication.logs(filter),
    queryFn: () => communicationService.listLogs(filter),
    enabled,
  });
}

/** Uma pagina do historico de mensagens (filtros e paginacao no banco na conta real). */
export function useMessageLogsPage(filter: MessageLogFilter) {
  return useQuery({
    queryKey: queryKeys.communication.logsPage(filter),
    queryFn: () => messageLogsPage(filter),
    // Trocar de pagina mantem a lista atual ate a proxima chegar.
    placeholderData: keepPreviousData,
  });
}

/** Historico agrupado por aluno (doc product/25, 10/12/2026). */
export function useMessageLogGroups(filter: MessageLogFilter) {
  return useQuery({
    queryKey: queryKeys.communication.logGroups(filter),
    queryFn: () => messageLogGroupsPage(filter),
    placeholderData: keepPreviousData,
  });
}

export function useRetryMessage() {
  const invalidate = useInvalidateCommunication();
  return useMutation({ mutationFn: (id: Id) => communicationService.retryFailedMessage(id), onSuccess: invalidate });
}

/** Alunos ativos para escolher o destinatario: so nome e telefone (mesmo cache dos seletores). */
export function useMessageRecipients() {
  return useQuery({
    queryKey: queryKeys.clients.options({ status: "active" }),
    queryFn: () => clientsService.listOptions({ status: "active" }),
  });
}

/** Alunos com WhatsApp, turmas ativas e status de autorizacao para o compositor de mensagens. */
export function useMessageComposerContext(enabled = true) {
  return useQuery({
    queryKey: queryKeys.communication.composerContext,
    queryFn: () => communicationService.getComposerContext(),
    enabled,
    staleTime: 0,
  });
}

/**
 * Modelos sugeridos para o aluno escolhido, pela situacao dele. Usa as mesmas
 * consultas (e o mesmo cache) da ficha, de Cobrancas e do Dashboard; sem
 * aluno ou com alguma consulta indisponivel, sobram os avisos.
 */
export function useMessageSuggestions(clientId?: Id) {
  const enabled = Boolean(clientId);
  const id = clientId ?? "";
  const { data: summary } = useQuery({
    queryKey: queryKeys.clients.summary(id),
    queryFn: () => studentSummaryService.getStudentSummary(id),
    enabled,
  });
  const { data: charges } = useQuery({
    queryKey: queryKeys.billing.charges({ studentId: id }),
    queryFn: () => billingService.listCharges({ studentId: id }),
    enabled,
  });
  const { data: streaks } = useQuery({
    queryKey: queryKeys.classes.absenceStreaks,
    queryFn: () => turmasService.listAbsenceStreaks(ABSENCE_STREAK),
    enabled,
  });
  if (!clientId) return [];
  return messageSuggestions({
    today: dateInSpace(),
    summary,
    charges,
    absenceStreak: streaks?.find((s) => s.studentId === clientId)?.streak ?? 0,
  });
}

/** Cartao "O Pro trabalhou por voce" (doc product/25, 26/12/2026). */
export function useProImpact(enabled = true) {
  return useQuery({
    queryKey: queryKeys.communication.proImpact,
    queryFn: () => communicationService.getProImpact(),
    enabled,
  });
}

export function useCommunicationMetrics() {
  return useQuery({
    queryKey: queryKeys.communication.metrics,
    queryFn: () => communicationService.getMetrics(),
  });
}

export interface WhatsAppSendInput {
  trigger: MessageTrigger;
  /** `aboutStudent`: o destinatario e o responsavel de um aluno menor; o texto abre falando do aluno. */
  recipient: { name: string; phone?: string; clientId?: Id; aboutStudent?: string };
  /** Valores das variaveis do modelo; {aluno} e {empresa} vem sozinhos. */
  values?: Record<string, string | undefined>;
  /** Texto pronto (dispensa o modelo), ex.: mensagem avulsa. */
  content?: string;
  chargeId?: Id;
  /** O usuario ja viu e revisou o texto (dialogo de mensagem): no oficial, envia sem perguntar. */
  reviewed?: boolean;
}

/**
 * Envia pelo WhatsApp do proprio espaco. No envio assistido (gratis), abre o
 * WhatsApp do aparelho com o texto pronto e registra "Aberto no WhatsApp"; no
 * oficial (Pro conectado), envia sozinho pela API. A aba abre no proprio
 * clique (sem bloqueio de pop-up); o registro vai depois.
 */
/** Espera entre as consultas e tempo maximo acompanhando uma mensagem "Na fila". */
const DELIVERY_POLL_MS = 1500;
const DELIVERY_WAIT_MS = 15_000;

/**
 * Acompanha uma mensagem "Na fila" ate a Meta responder (enviada ou recusada),
 * por ate 15 s (10/12/2026). Sem resposta nesse tempo, volta "Na fila".
 */
async function waitForDelivery(logId: string): Promise<{ status: MessageLog["status"]; errorReason?: string }> {
  const deadline = Date.now() + DELIVERY_WAIT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, DELIVERY_POLL_MS));
    const read = messageDeliveryStatus(logId);
    if (!read) return { status: "sent" };
    const current = await read.catch(() => null);
    if (current && current.status !== "queued") return current;
  }
  return { status: "queued" };
}

export function useWhatsAppSend() {
  const { data: connection } = useWhatsAppConnection();
  const { data: templates } = useMessageTemplates();
  const { data: organization } = useOrganization();
  const invalidate = useInvalidateCommunication();
  const register = useMutation({
    mutationFn: (payload: SendMessagePayload) => communicationService.registerAssistedMessage(payload),
    onSuccess: invalidate,
  });
  const send = useMutation({
    mutationFn: (payload: SendMessagePayload) => communicationService.sendMessage(payload),
    onSuccess: invalidate,
  });
  const mode = connection?.mode ?? "assisted";

  function compose(
    trigger: MessageTrigger,
    values: WhatsAppSendInput["values"] = {},
    name = "",
    aboutStudent?: string,
  ): string {
    const template = templates?.find((t) => t.trigger === trigger);
    if (!template) return "";
    const text = fillMessage(template.content, { aluno: name, empresa: organization?.name, ...values });
    return aboutStudent && text ? `Sobre ${aboutStudent}:\n${text}` : text;
  }

  function sendMessage(input: WhatsAppSendInput): void {
    const phone = whatsappNumber(input.recipient.phone);
    if (!phone) {
      toast.error(`${input.recipient.name || "O aluno"} não tem um WhatsApp com DDD no cadastro.`);
      return;
    }
    const content = (input.content ?? compose(input.trigger, input.values, input.recipient.name, input.recipient.aboutStudent)).trim();
    if (!content) {
      toast.error("Não foi possível montar a mensagem. Confira o modelo em Comunicação.");
      return;
    }
    const payload: SendMessagePayload = {
      recipientName: input.recipient.name,
      recipientPhone: phone,
      content,
      trigger: input.trigger,
      clientId: input.recipient.clientId,
      chargeId: input.chargeId,
      // No oficial, texto igual ao do modelo sai pelo modelo aprovado da Meta (o servidor confere).
      variables: { aluno: input.recipient.name, empresa: organization?.name, ...input.values },
    };
    if (mode === "official") {
      // A API envia sozinha: um toque num aviso nunca manda direto, confirma
      // vendo o texto. Promessa em vez do callback do `mutate`: quem chamou
      // costuma fechar o dialogo na hora, e o callback nao roda depois de desmontar.
      const confirmed = input.reviewed ? Promise.resolve(true) : confirmOfficialSend(input.recipient.name, content);
      void confirmed.then((ok) => {
        if (!ok) return;
        const name = input.recipient.name;
        const toastId = toast.loading(`Enviando para ${name}...`);
        send
          .mutateAsync(payload)
          .then(async (log) => {
            // Resultado de verdade (10/12/2026): a mensagem nasce "Na fila" e a
            // Meta responde segundos depois; o toast espera a resposta em vez de
            // mostrar sucesso de algo que a Meta recusou.
            const final = log.status === "queued" ? await waitForDelivery(log.id) : log;
            invalidate();
            if (final.status === "failed") {
              const reason = messageFailureText(final.errorReason)?.text ?? "A Meta recusou o envio.";
              // Recusa que o WhatsApp do aparelho resolve: oferece o envio assistido.
              // Titulo curto e motivo embaixo; o botao vai abaixo do texto
              // (`toast-action-below`), senao o rotulo longo espreme o texto.
              toast.error(`Não enviada para ${name}`, {
                id: toastId,
                description: reason,
                duration: 15_000,
                classNames: { toast: "toast-action-below" },
                ...(assistedSendResolves(final.errorReason)
                  ? {
                      action: {
                        label: "Enviar pelo WhatsApp do aparelho",
                        onClick: () => {
                          register.mutate(payload);
                          openWhatsApp(whatsappLink(phone, content));
                        },
                      },
                    }
                  : {}),
              });
              return;
            }
            if (final.status === "queued") {
              toast(`Mensagem para ${name} ainda na fila. Acompanhe no Histórico.`, { id: toastId });
              return;
            }
            toast.success(`Mensagem enviada para ${name}.`, { id: toastId });
          })
          .catch((err: unknown) =>
            toast.error(getErrorMessage(err, "Não foi possível enviar a mensagem."), { id: toastId }),
          );
      });
      return;
    }
    // Registro antes de sair: no app instalado o WhatsApp abre na mesma janela.
    register.mutate(payload);
    openWhatsApp(whatsappLink(phone, content));
  }

  return {
    mode,
    connection,
    /** Modelos carregados: os botoes podem montar a mensagem. */
    ready: Boolean(templates && organization),
    /** O modelo esta ligado em Comunicacao (os envios automaticos respeitam o desligado). */
    enabled: (trigger: MessageTrigger) => templates?.find((t) => t.trigger === trigger)?.enabled !== false,
    isSending: send.isPending,
    compose,
    send: sendMessage,
    /**
     * Envio pelo WhatsApp do aparelho de uma mensagem ja montada (10/12/2026): a
     * alternativa quando a Meta recusou. Registra "Aberto no WhatsApp" e abre.
     */
    sendAssisted: (payload: SendMessagePayload) => {
      register.mutate(payload);
      openWhatsApp(whatsappLink(payload.recipientPhone, payload.content));
    },
    /** Disparo direto pela API oficial (para lote apos confirmacao unica no dialogo). */
    sendOfficialDirect: (payload: SendMessagePayload) => send.mutateAsync(payload),
  };
}

/** Pesquisa de satisfacao (doc product/37): rodadas com o NPS e as respostas. */
export function useSatisfactionRounds(enabled = true) {
  return useQuery({
    queryKey: queryKeys.communication.satisfaction,
    queryFn: () => communicationService.listSatisfactionRounds(),
    enabled,
  });
}

/** Quantos recebem a pesquisa agora (abre com o dialogo de envio). */
export function useSatisfactionPreview(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.communication.satisfactionPreview,
    queryFn: () => communicationService.previewSatisfactionRound(),
    enabled,
  });
}

export function useStartSatisfactionRound() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => communicationService.startSatisfactionRound(),
    onSuccess: (result) => {
      // Rodadas, lembretes (envio assistido) e historico de mensagens.
      void queryClient.invalidateQueries({ queryKey: queryKeys.communication.all });
      const assisted = result.invited - result.queued;
      toast.success(
        assisted > 0
          ? `Pesquisa criada para ${result.invited} ${result.invited === 1 ? "aluno" : "alunos"}. Envie pelos Lembretes do Painel.`
          : `Pesquisa enviada para ${result.invited} ${result.invited === 1 ? "aluno" : "alunos"}.`,
      );
    },
    onError: (error) => toast.error(getErrorMessage(error, "Não foi possível enviar a pesquisa.")),
  });
}
