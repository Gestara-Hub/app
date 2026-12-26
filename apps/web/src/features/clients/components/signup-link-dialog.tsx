"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Copy, Link2, Lock } from "lucide-react";
import type { StudentSignupLink } from "@gestarahub/contracts";
import { getErrorMessage } from "@gestarahub/core/api-error";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PLAN_SETTINGS_HREF } from "@/components/shared/feature-locked";
import { queryKeys } from "@/lib/queryKeys";
import { toast } from "@/lib/toast";
import { whatsappShareLink } from "@/lib/whatsapp";
import { useHasFeature } from "@/features/auth";
import { useOrganization } from "@/features/settings";
import {
  cancelStudentSignupLinkAction,
  createStudentSignupLinkAction,
  listStudentSignupLinksAction,
} from "@/services/clients/studentSignupLinkActions";

const STATUS_LABEL: Record<StudentSignupLink["status"], string> = {
  open: "Aberto",
  used: "Usado",
  expired: "Venceu",
  canceled: "Cancelado",
};

function shareMessage(organizationName: string, url: string): string {
  return `Olá! Para fazer o seu cadastro em ${organizationName}, preencha por este link (vale 3 dias): ${url}`;
}

/**
 * Link de cadastro do aluno (doc product/34): gera um link de uso unico, que
 * vale 3 dias, para mandar pelo WhatsApp. Mostra os ultimos e cancela os abertos.
 */
export function SignupLinkDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const inPlan = useHasFeature()("student_signup");
  const organizationName = useOrganization().data?.name ?? "o espaço";
  const queryClient = useQueryClient();
  const { data: links } = useQuery({
    queryKey: queryKeys.clients.signupLinks,
    queryFn: () => listStudentSignupLinksAction(),
    enabled: open && inPlan,
  });
  const [current, setCurrent] = useState<StudentSignupLink | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => queryClient.invalidateQueries({ queryKey: queryKeys.clients.signupLinks });
  const changeOpen = (next: boolean) => {
    if (!next) setCurrent(null);
    onOpenChange(next);
  };

  const generate = async () => {
    setBusy(true);
    try {
      const link = await createStudentSignupLinkAction();
      setCurrent(link);
      void load();
    } catch (error) {
      toast.error(getErrorMessage(error, "Não foi possível gerar o link."));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o link e copie.");
    }
  };

  const cancel = async (link: StudentSignupLink) => {
    setBusy(true);
    try {
      await cancelStudentSignupLinkAction(link.id);
      toast.success("Link cancelado.");
      if (current?.id === link.id) setCurrent(null);
      void load();
    } catch (error) {
      toast.error(getErrorMessage(error, "Não foi possível cancelar o link."));
    } finally {
      setBusy(false);
    }
  };

  const others = (links ?? []).filter((l) => l.id !== current?.id);

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>Link de cadastro</DialogTitle>
          <DialogDescription>O aluno ou o responsável preenche os dados, já prontos para a cobrança.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-5">
          {!inPlan ? (
            <div className="flex items-start gap-3 rounded-lg border border-dashed p-4 text-sm">
              <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="space-y-2">
                <p className="text-foreground">Disponível no Plano Profissional.</p>
                <Button variant="outline" asChild>
                  <Link href={PLAN_SETTINGS_HREF}>Ver Plano Profissional</Link>
                </Button>
              </div>
            </div>
          ) : (
            <>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                <li>Vale 3 dias e serve para um envio.</li>
                <li>O responsável cadastra até 5 alunos, como irmãos.</li>
                <li>Você completa a turma e o plano depois.</li>
              </ul>

              {current ? (
                <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Link2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <p className="min-w-0 break-all text-sm text-foreground">{current.url}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => void copy(current.url)}>
                      <Copy className="size-4" />
                      Copiar link
                    </Button>
                    <Button variant="outline" asChild>
                      <a href={whatsappShareLink(shareMessage(organizationName, current.url))} target="_blank" rel="noopener noreferrer">
                        Enviar pelo WhatsApp
                      </a>
                    </Button>
                  </div>
                </div>
              ) : (
                <Button className="w-full" onClick={() => void generate()} disabled={busy}>
                  <Link2 className="size-4" />
                  {busy ? "Gerando..." : "Gerar link"}
                </Button>
              )}

              {others.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Últimos links</p>
                  <ul className="divide-y rounded-lg border">
                    {others.map((link) => (
                      <li key={link.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                        <div className="min-w-0">
                          <p className="text-foreground">
                            {STATUS_LABEL[link.status]}
                            {link.status === "used" ? ` · ${link.studentsCreated} ${link.studentsCreated === 1 ? "aluno" : "alunos"}` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Gerado em {format(parseISO(link.createdAt), "dd/MM 'às' HH:mm")}
                            {link.createdByName ? ` por ${link.createdByName}` : ""}
                            {link.status === "open" ? ` · vale até ${format(parseISO(link.expiresAt), "dd/MM 'às' HH:mm")}` : ""}
                          </p>
                        </div>
                        {link.status === "open" ? (
                          <div className="flex shrink-0 gap-1">
                            <Button variant="ghost" size="icon" aria-label="Copiar link" onClick={() => void copy(link.url)}>
                              <Copy className="size-4" />
                            </Button>
                            <Button variant="ghost" onClick={() => void cancel(link)} disabled={busy}>
                              Cancelar
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
