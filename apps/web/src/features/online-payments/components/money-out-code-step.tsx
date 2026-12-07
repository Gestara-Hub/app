"use client";

import { useEffect, useState } from "react";
import { Loader2, Mail, ShieldCheck, Smartphone } from "lucide-react";
import { RequiredMark } from "@/components/form";
import { Button } from "@/components/ui/button";
import { DialogBody } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCountdown } from "@/hooks/use-countdown";
import {
  sendMoneyOutEmailCodeAction,
  type MoneyOutCodeResult,
  type MoneyOutCodeTarget,
  type MoneyOutConfirmation,
} from "@/services/onlinePayments/actions";

/** Passo do codigo ja aberto (o servidor disse que precisa). */
export type MoneyOutCodeStarted = Extract<MoneyOutCodeResult, { required: true }>;

interface MoneyOutCodeStepProps {
  target: MoneyOutCodeTarget;
  started: MoneyOutCodeStarted;
  /** "o saque de R$ 150,00" */
  what: string;
  confirmLabel: string;
  pendingLabel: string;
  pending: boolean;
  /** Erro do codigo devolvido pelo servidor. */
  error: string | null;
  onConfirm: (confirmation: MoneyOutConfirmation) => void;
  onBack: () => void;
}

/**
 * Codigo antes de tirar dinheiro (07/12/2026, doc technical/25 §9): saque e
 * estorno de verdade pedem o codigo do aplicativo autenticador ou, sem ele, o
 * que chega no e-mail da conta. Quem usa e-mail ve o convite para o aplicativo.
 */
export function MoneyOutCodeStep({
  target,
  started,
  what,
  confirmLabel,
  pendingLabel,
  pending,
  error,
  onConfirm,
  onBack,
}: MoneyOutCodeStepProps) {
  const [method, setMethod] = useState(started.method);
  const [maskedEmail, setMaskedEmail] = useState(started.maskedEmail);
  const [code, setCode] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const resend = useCountdown();
  const { start: startCountdown } = resend;

  useEffect(() => {
    if (started.method === "email") startCountdown(started.resendInSeconds);
  }, [started, startCountdown]);

  const sendEmail = async () => {
    setSending(true);
    setLocalError(null);
    try {
      const res = await sendMoneyOutEmailCodeAction(target);
      if (!res.ok) {
        setLocalError(res.message);
        if (res.resendInSeconds) startCountdown(res.resendInSeconds);
        return;
      }
      if (res.required && res.method === "email") {
        setMethod("email");
        setMaskedEmail(res.maskedEmail);
        setCode("");
        startCountdown(res.resendInSeconds);
      }
    } catch {
      setLocalError("Não foi possível enviar o código. Tente novamente.");
    } finally {
      setSending(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setLocalError(method === "app" ? "Digite os 6 números do aplicativo." : "Digite os 6 números do e-mail.");
      return;
    }
    setLocalError(null);
    // Limpa o campo: se o servidor recusar, a pessoa digita de novo.
    setCode("");
    onConfirm({ method, code });
  };

  const shownError = localError ?? error;
  const busy = pending || sending;

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden" data-testid="money-out-code">
      <DialogBody className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-border/70 bg-muted/40 p-3.5">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="min-w-0 space-y-0.5">
            <p className="break-words text-sm font-semibold text-foreground">Confirme {what}</p>
            <p className="break-words text-sm text-muted-foreground">
              {method === "app"
                ? "Digite o código do seu aplicativo autenticador."
                : `Enviamos um código para ${maskedEmail}.`}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="money-out-code">
            <span>
              {method === "app" ? "Código do aplicativo" : "Código do e-mail"}
              <RequiredMark />
            </span>
          </Label>
          <Input
            id="money-out-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
            className="text-center font-mono text-lg tracking-[0.5em] md:text-lg"
            disabled={busy}
            aria-invalid={Boolean(shownError)}
            aria-describedby={shownError ? "money-out-code-error" : undefined}
          />
          {shownError ? (
            <p id="money-out-code-error" role="alert" className="text-sm text-destructive">
              {shownError}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {method === "app" ? (
            <Button type="button" variant="link" className="h-auto p-0" disabled={busy} onClick={sendEmail}>
              {sending ? <Loader2 className="animate-spin" /> : <Mail />}
              Receber por e-mail
            </Button>
          ) : (
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              disabled={busy || resend.seconds > 0}
              onClick={sendEmail}
            >
              {sending ? <Loader2 className="animate-spin" /> : null}
              {resend.seconds > 0 ? `Reenviar código em ${resend.seconds} s` : "Reenviar código"}
            </Button>
          )}
        </div>

        {method === "email" && started.method === "email" ? (
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Smartphone className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 break-words">
              Mais rápido com o aplicativo autenticador: ligue em Segurança, no menu da sua conta.
            </span>
          </p>
        ) : null}
      </DialogBody>

      <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border/40 bg-background p-6 pt-4 sm:flex sm:justify-end">
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
          Voltar
        </Button>
        <Button type="submit" disabled={busy}>
          {pending ? pendingLabel : confirmLabel}
        </Button>
      </div>
    </form>
  );
}
