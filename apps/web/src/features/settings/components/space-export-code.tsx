"use client";

import { useState } from "react";
import { MoneyOutCodeStep, type MoneyOutCodeStarted } from "@/features/online-payments";
import { downloadServerFile } from "@/lib/documents/open-document";
import { toast } from "@/lib/toast";
import { startMoneyOutCodeAction, type MoneyOutConfirmation } from "@/services/onlinePayments/actions";

const TARGET = { kind: "space_export" as const };

/**
 * "Baixar os dados" do espaco com o codigo do aplicativo ou do e-mail
 * (15/12/2026, doc product/24 §8.3). A tela chama `begin` no botao e, com
 * `started`, mostra `SpaceExportCodeStep` no lugar do conteudo.
 */
export function useSpaceExport() {
  const [started, setStarted] = useState<MoneyOutCodeStarted | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  const begin = async () => {
    setError(null);
    setCodeError(null);
    setBusy(true);
    try {
      const res = await startMoneyOutCodeAction(TARGET);
      if (!res.ok) setError(res.message);
      else if (res.required) setStarted(res);
    } catch {
      setError("Não foi possível pedir o código. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (confirmation: MoneyOutConfirmation) => {
    setCodeError(null);
    setBusy(true);
    const res = await downloadServerFile("/api/space-export", confirmation, "dados-do-espaco.json");
    setBusy(false);
    if (!res.ok) {
      setCodeError(res.message);
      return;
    }
    setStarted(null);
    toast.success("Dados baixados.");
  };

  const cancel = () => {
    setStarted(null);
    setCodeError(null);
  };

  return { started, busy, error, codeError, begin, confirm, cancel };
}

export function SpaceExportCodeStep({ state }: { state: ReturnType<typeof useSpaceExport> }) {
  if (!state.started) return null;
  return (
    <MoneyOutCodeStep
      target={TARGET}
      started={state.started}
      what="o download dos dados do espaço"
      confirmLabel="Baixar dados"
      pendingLabel="Baixando..."
      pending={state.busy}
      error={state.codeError}
      onConfirm={(confirmation) => void state.confirm(confirmation)}
      onBack={state.cancel}
    />
  );
}
