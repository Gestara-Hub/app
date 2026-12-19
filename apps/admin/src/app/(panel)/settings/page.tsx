import type { Metadata } from "next";
import { PLATFORM_FLAGS, type FeatureRolloutKey, type FeatureRolloutMode, type PlatformSwitchKey } from "@gestarahub/contracts";
import { EMAIL_ICON_VERSION, hostedEmailAssetUrl } from "@gestarahub/core/email-layouts";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmSubmit } from "@/components/shared/confirm-submit";
import { RelativeTime } from "@/components/shared/relative-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { readActivationSettings } from "@/lib/server/activation-emails";
import { requireAdmin } from "@/lib/server/context";
import { getEnv } from "@/lib/server/env";
import { readFlags, readPlatformLinks, readPlatformTexts, readRollouts, readSupportParams, readSwitches, ROLLOUT_LABEL } from "@/lib/server/platform-settings";
import { ActivationSenderForm } from "./activation-sender-form";
import { ActivationPreviews } from "./activation-previews";
import { AddPilotForm } from "./add-pilot-form";
import { PlatformLinkForm } from "./platform-link-form";
import { PlatformTextForm } from "./platform-text-form";
import { SupportParamForm } from "./support-param-form";
import { removePilotSpaceAction, setActivationEmailsAction, setFlagAction, setRolloutModeAction, setSwitchAction } from "./actions";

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
  const [switches, rollouts, links, flags, texts, activation, supportParams] = await Promise.all([
    readSwitches(),
    readRollouts(),
    readPlatformLinks(),
    readFlags(),
    readPlatformTexts(),
    readActivationSettings(),
    readSupportParams(),
  ]);
  const webUrl = getEnv().WEB_APP_URL.replace(/\/+$/, "");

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

        <Card>
          <CardHeader>
            <CardTitle className="text-base">E-mails automáticos de início</CardTitle>
            <CardDescription>Ajuda a quem criou o espaço e parou antes da primeira matrícula.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  <span className="break-words">Envio automático</span>
                  <Badge variant={activation.enabled ? "secondary" : "outline"}>{activation.enabled ? "Ligado" : "Desligado"}</Badge>
                </p>
                <p className="break-words text-sm text-muted-foreground">
                  {activation.enabled
                    ? "Dia útil, às 9h, no máximo 2 por espaço."
                    : "Ninguém recebe. Ao ligar, só entram espaços novos."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <ActivationPreviews senderName={activation.senderName} appUrl={webUrl} icon={{ hostedIconUrl: hostedEmailAssetUrl(webUrl, "email-icon.png", EMAIL_ICON_VERSION) }} />
                <form action={setActivationEmailsAction}>
                  <input type="hidden" name="enabled" value={activation.enabled ? "0" : "1"} />
                  <ConfirmSubmit
                    title={activation.enabled ? "Desligar os e-mails automáticos?" : "Ligar os e-mails automáticos?"}
                    description={
                      activation.enabled
                        ? "Nenhum espaço recebe mais. O que já foi enviado continua registrado."
                        : activation.since
                          ? "Os envios voltam no próximo dia útil, às 9h."
                          : "Só espaços criados a partir de agora recebem."
                    }
                    confirmLabel={activation.enabled ? "Desligar" : "Ligar"}
                    destructive={activation.enabled}
                  >
                    {activation.enabled ? "Desligar" : "Ligar"}
                  </ConfirmSubmit>
                </form>
              </div>
            </div>
            <div className="mt-4 space-y-1.5 border-t pt-4">
              <p className="text-sm font-medium">Quem assina</p>
              <ActivationSenderForm key={activation.senderName ?? ""} value={activation.senderName ?? ""} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ofertas</CardTitle>
            <CardDescription>O que está à venda para os espaços.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {flags.map(({ key, on, updatedAt }) => {
                const copy = PLATFORM_FLAGS.find((f) => f.key === key)!;
                return (
                  <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        <span className="break-words">{copy.label}</span>
                        <Badge variant={on ? "secondary" : "outline"}>{on ? "À venda" : "Fora da venda"}</Badge>
                      </p>
                      <p className="break-words text-sm text-muted-foreground">
                        {on ? copy.on : copy.off}
                        {updatedAt ? (
                          <>
                            {" "}Mudou <RelativeTime date={updatedAt} />.
                          </>
                        ) : null}
                      </p>
                    </div>
                    <form action={setFlagAction}>
                      <input type="hidden" name="key" value={key} />
                      <input type="hidden" name="on" value={on ? "0" : "1"} />
                      <ConfirmSubmit
                        title={on ? `Tirar da venda: ${copy.label.toLowerCase()}?` : `Pôr à venda: ${copy.label.toLowerCase()}?`}
                        description={on ? copy.off : copy.on}
                        confirmLabel={on ? "Tirar da venda" : "Pôr à venda"}
                        destructive={on}
                      >
                        {on ? "Tirar da venda" : "Pôr à venda"}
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
            <CardTitle className="text-base">Contato e textos</CardTitle>
            <CardDescription>Dados que mudam com o tempo. Vazio volta ao padrão.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {texts.map(({ def, value, updatedAt }) => (
              <div key={def.key} className="space-y-2">
                <p className="text-sm font-medium">{def.label}</p>
                <p className="break-words text-sm text-muted-foreground">
                  Aparece em: {def.usedIn}
                  {updatedAt ? (
                    <>
                      {" "}Mudou <RelativeTime date={updatedAt} />.
                    </>
                  ) : null}
                </p>
                <PlatformTextForm
                  textKey={def.key}
                  label={def.label}
                  value={value}
                  defaultValue={def.defaultValue}
                  inputMode={def.kind === "email" ? "email" : def.kind === "count" ? "numeric" : "url"}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Suporte</CardTitle>
            <CardDescription>Meta de resposta, avisos e limites do assistente.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {supportParams.map(({ def, value, updatedAt }) => (
              <div key={def.key} className="space-y-2">
                <p className="text-sm font-medium">{def.label}</p>
                <p className="break-words text-sm text-muted-foreground">
                  {def.usedIn}
                  {updatedAt ? (
                    <>
                      {" "}Mudou <RelativeTime date={updatedAt} />.
                    </>
                  ) : null}
                </p>
                <SupportParamForm
                  paramKey={def.key}
                  label={def.label}
                  kind={def.kind === "email" ? "email" : def.money ? "money" : "int"}
                  value={def.money ? (Number(value) / 100).toFixed(2).replace(".", ",") : String(value)}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Links da Meta</CardTitle>
            <CardDescription>Ajuste aqui quando a Meta mudar a tela.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {links.map(({ def, value, updatedAt }) => (
              <div key={def.key} className="space-y-2">
                <p className="text-sm font-medium">{def.label}</p>
                <p className="break-words text-sm text-muted-foreground">
                  Abre em {def.usedIn}
                  {def.placeholder ? (
                    <>
                      {" "}
                      <code className="font-mono">{def.placeholder}</code> vira o id de cada espaço.
                    </>
                  ) : null}
                  {updatedAt ? (
                    <>
                      {" "}Mudou <RelativeTime date={updatedAt} />.
                    </>
                  ) : null}
                </p>
                <PlatformLinkForm linkKey={def.key} label={def.label} url={value} defaultUrl={def.defaultUrl} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
