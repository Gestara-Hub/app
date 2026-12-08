import type { Metadata } from "next";
import type { FeatureRolloutKey, FeatureRolloutMode, PlatformSwitchKey } from "@gestarahub/contracts";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmSubmit } from "@/components/shared/confirm-submit";
import { RelativeTime } from "@/components/shared/relative-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/server/context";
import { readRollouts, readSwitches, ROLLOUT_LABEL } from "@/lib/server/platform-settings";
import { AddPilotForm } from "./add-pilot-form";
import { removePilotSpaceAction, setRolloutModeAction, setSwitchAction } from "./actions";

export const metadata: Metadata = { title: "Configurações" };

/** Texto de cada interruptor: o que faz e o que acontece quando pausa. */
const SWITCH_COPY: Record<PlatformSwitchKey, { label: string; on: string; off: string }> = {
  "online_payments.new_accounts_enabled": {
    label: "Novas contas de recebimento",
    on: "Espaços ativam a conta. Cada uma custa R$ 12,90 à conta principal.",
    off: "Ninguém ativa conta nova. Quem já tem segue recebendo.",
  },
  "online_payments.charges_enabled": {
    label: "Cobrança online",
    on: "Pix e link no app e na página da cobrança.",
    off: "Sem Pix e link novos. Pagamento é registrado à mão.",
  },
  "online_payments.withdrawals_enabled": {
    label: "Saque e estorno pelo app",
    on: "Saque Pix da conta e estorno ao aluno.",
    off: "Saque e estorno recusados no app.",
  },
  "whatsapp.official_sending_enabled": {
    label: "WhatsApp oficial",
    on: "Envio pelo número de cada espaço.",
    off: "Mensagens ficam Falhou e reenviam pelo Histórico.",
  },
  "events.public_signup_enabled": {
    label: "Inscrição em evento pelo link",
    on: "Página pública de inscrição dos eventos.",
    off: "A página recusa inscrições novas.",
  },
  "signup.new_spaces_enabled": {
    label: "Cadastro de espaço novo",
    on: "Cadastro pelo site, por e-mail ou Google.",
    off: "Sem espaços novos. Convites para equipe seguem.",
  },
};

const ROLLOUT_COPY: Record<FeatureRolloutKey, { label: string; description: string }> = {
  student_area: { label: ROLLOUT_LABEL.student_area, description: "Em construção. Ligue primeiro nos espaços piloto." },
};

const MODE_LABEL: Record<FeatureRolloutMode, string> = { off: "Ninguém", pilot: "Só piloto", all: "Todos" };

export default async function SettingsPage() {
  await requireAdmin("settings:manage");
  const [switches, rollouts] = await Promise.all([readSwitches(), readRollouts()]);

  return (
    <>
      <PageHeader title="Configurações da plataforma" description="Vale para todos os espaços em até 30 segundos, sem deploy." />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Botões de emergência</CardTitle>
            <CardDescription>Pause uma parte do sistema quando um parceiro der problema.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {(Object.keys(SWITCH_COPY) as PlatformSwitchKey[]).map((key) => {
                const enabled = switches[key];
                const copy = SWITCH_COPY[key];
                return (
                  <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        <span className="break-words">{copy.label}</span>
                        <Badge variant={enabled ? "secondary" : "destructive"}>{enabled ? "Ligado" : "Pausado"}</Badge>
                      </p>
                      <p className="break-words text-sm text-muted-foreground">{enabled ? copy.on : copy.off}</p>
                    </div>
                    <form action={setSwitchAction}>
                      <input type="hidden" name="key" value={key} />
                      <input type="hidden" name="enabled" value={enabled ? "0" : "1"} />
                      <ConfirmSubmit
                        title={enabled ? `Pausar ${copy.label.toLowerCase()}?` : `Ligar ${copy.label.toLowerCase()}?`}
                        description={enabled ? copy.off : copy.on}
                        confirmLabel={enabled ? "Pausar" : "Ligar"}
                        destructive={enabled}
                      >
                        {enabled ? "Pausar" : "Ligar"}
                      </ConfirmSubmit>
                    </form>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Liberação por espaço</CardTitle>
            <CardDescription>Novidade grande liga primeiro em alguns espaços, depois em todos.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {rollouts.map((rollout) => {
              const copy = ROLLOUT_COPY[rollout.feature];
              return (
                <section key={rollout.feature} className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        <span className="break-words">{copy.label}</span>
                        <Badge variant={rollout.mode === "off" ? "outline" : "secondary"}>{MODE_LABEL[rollout.mode]}</Badge>
                      </p>
                      <p className="break-words text-sm text-muted-foreground">
                        {copy.description}
                        {rollout.updatedAt ? (
                          <>
                            {" "}Mudou <RelativeTime date={rollout.updatedAt} />.
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(["off", "pilot"] as const).map((mode) => (
                        <form key={mode} action={setRolloutModeAction}>
                          <input type="hidden" name="feature" value={rollout.feature} />
                          <input type="hidden" name="mode" value={mode} />
                          <Button type="submit" variant={rollout.mode === mode ? "default" : "outline"} disabled={rollout.mode === mode}>
                            {MODE_LABEL[mode]}
                          </Button>
                        </form>
                      ))}
                      <form action={setRolloutModeAction}>
                        <input type="hidden" name="feature" value={rollout.feature} />
                        <input type="hidden" name="mode" value="all" />
                        <ConfirmSubmit
                          title={`Liberar ${copy.label.toLowerCase()} para todos?`}
                          description="Todos os espaços passam a ver a novidade na hora."
                          confirmLabel="Liberar para todos"
                          variant={rollout.mode === "all" ? "default" : "outline"}
                          disabled={rollout.mode === "all"}
                        >
                          {MODE_LABEL.all}
                        </ConfirmSubmit>
                      </form>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-lg border p-3">
                    <p className="text-sm font-medium">Espaços piloto</p>
                    {rollout.spaces.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Nenhum espaço no piloto.</p>
                    ) : (
                      <ul className="divide-y text-sm">
                        {rollout.spaces.map((space) => (
                          <li key={space.id} className="flex items-center justify-between gap-3 py-2">
                            <a href={`/spaces/${space.id}`} className="min-w-0 break-words font-medium hover:underline">
                              {space.name}
                            </a>
                            <form action={removePilotSpaceAction}>
                              <input type="hidden" name="feature" value={rollout.feature} />
                              <input type="hidden" name="organizationId" value={space.id} />
                              <Button type="submit" variant="ghost">
                                Tirar
                              </Button>
                            </form>
                          </li>
                        ))}
                      </ul>
                    )}
                    <AddPilotForm feature={rollout.feature} />
                  </div>
                </section>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
