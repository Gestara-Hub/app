"use client";

import { useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertTriangle } from "lucide-react";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { Button } from "@/components/ui/button";
import { useConfirmAction } from "@/components/shared/confirm-action-dialog";
import { toast } from "@/lib/toast";
import { useCurrentUser } from "@/features/auth";
import { GatewayClosureDrawer, useCancelGatewayClosure } from "@/features/online-payments";
import { isDemoSpace } from "@/lib/demo";
import { useOrganization } from "../hooks/use-settings";
import { SpaceDeletionDrawer } from "./space-deletion-drawer";

/**
 * Zona de perigo (14/12/2026, doc product/24 §8): fim da aba Geral, so o dono.
 * Encerrar a conta de recebimento (etapa 1) e excluir o espaco com 30 dias para
 * desfazer (etapa 3). Fora da demonstracao.
 */
function shortDate(iso?: string): string {
  if (!iso) return "";
  try {
    return format(new Date(iso), "dd/MM/yyyy", { locale: ptBR });
  } catch {
    return "";
  }
}

export function DangerZoneCard() {
  const user = useCurrentUser();
  const { data: org } = useOrganization();
  const [closing, setClosing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const cancelClosure = useCancelGatewayClosure();
  const { confirm, dialog } = useConfirmAction();

  if (user.profile !== "owner" || !org || isDemoSpace(org.id)) return null;
  const online = org.settings?.onlinePayments;
  const closure = online?.closure;
  const hasAccount = Boolean(online?.gatewayAccountId) && online?.gatewayStatus !== "not_configured";
  const showGateway = hasAccount || Boolean(closure);

  async function giveUp() {
    if (
      !(await confirm({
        title: "Desistir do encerramento?",
        description: "A conta de recebimento continua aberta. A cobrança online segue desligada até você ligar de novo.",
        confirmLabel: "Desistir",
        cancelLabel: "Voltar",
      }))
    ) {
      return;
    }
    try {
      const res = await cancelClosure.mutateAsync();
      if (res.success) toast.success("Pedido de encerramento cancelado.");
      else toast.error(res.error ?? "Não foi possível desistir agora.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Não foi possível desistir agora."));
    }
  }

  return (
    <section className="rounded-xl border border-destructive/40 bg-destructive/5 px-5 py-5 sm:px-6" aria-labelledby="danger-zone-title">
      {dialog}
      <div className="mb-4 flex items-start gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
          <AlertTriangle className="size-4" />
        </div>
        <div className="min-w-0">
          <h2 id="danger-zone-title" className="text-sm font-semibold leading-tight text-foreground">
            Zona de perigo
          </h2>
          <p className="mt-0.5 break-words text-xs text-muted-foreground">Ações que encerram serviços ou o espaço.</p>
        </div>
      </div>
      <div className="space-y-3">
        {showGateway ? (
          <div className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">Encerrar conta de recebimento</p>
              <p className="mt-0.5 break-words text-xs text-muted-foreground">
                {closure?.status === "closed"
                  ? `Conta encerrada no Asaas em ${shortDate(closure.closedAt)}.`
                  : closure?.status === "requested"
                    ? `Pedido em ${shortDate(closure.requestedAt)}. A equipe do GestaraHub encerra no Asaas.`
                    : "Para de receber Pix, cartão e boleto pelo Asaas."}
              </p>
            </div>
            {closure?.status === "requested" ? (
              <Button type="button" variant="outline" disabled={cancelClosure.isPending} onClick={() => void giveUp()}>
                {cancelClosure.isPending ? "Desistindo..." : "Desistir"}
              </Button>
            ) : !closure ? (
              <Button type="button" variant="destructive" onClick={() => setClosing(true)}>
                Encerrar conta
              </Button>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Excluir o espaço</p>
            <p className="mt-0.5 break-words text-xs text-muted-foreground">Apaga o espaço e os dados. Dá para desfazer em 30 dias.</p>
          </div>
          <Button type="button" variant="destructive" onClick={() => setDeleting(true)}>
            Excluir espaço
          </Button>
        </div>
      </div>
      <GatewayClosureDrawer open={closing} onOpenChange={setClosing} organizationId={org.id} />
      <SpaceDeletionDrawer open={deleting} onOpenChange={setDeleting} organizationId={org.id} />
    </section>
  );
}
