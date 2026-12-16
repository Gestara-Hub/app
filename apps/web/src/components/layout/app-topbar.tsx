"use client";

import { useTeamWords } from "@/features/settings";
import { useEffect, useState, useTransition } from "react";
import { useAppRouter } from "@/lib/use-app-router";
import { toast } from "@/lib/toast";
import type { UserProfile } from "@gestarahub/contracts";
import { AtSign, Building2, Check, CircleHelp, FileText, LifeBuoy, Lock, LogOut, ShieldCheck, SlidersHorizontal, Sparkles, Users } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/app/(auth)/actions";
import { clearCheckInLists } from "@/features/events";
import { switchDemoProfileAction } from "@/app/(auth)/signup-actions";
import { resetAnalytics } from "@/lib/analytics";
import { startNavigationProgress } from "@/lib/unsaved-changes";
import { userInitials } from "@/lib/session";
import { userProfileLabel } from "@/lib/labels";
import { AccessEmailDialog, LeaveSpaceDialog, TwoFactorDialog, useCanLeaveSpace, useCurrentUser, useGoogleOnlyAccount } from "@/features/auth";
import { useOrganization, useUnit } from "@/features/settings";
import { DEMO_USERS, isDemoOrganization, isDemoSpace } from "@/lib/demo";
import { settingsService } from "@/services/settings/settingsService";
import { UserPreferencesDialog } from "@/features/preferences";
import { RemindersBell } from "@/features/dashboard";
import { AccountMenuTip } from "./account-menu-tip";
import { openHelp, openSupport, useSupportUnread } from "@/features/support";
import { onOpenReleaseNotes, ReleaseNotesSheet, useUnseenRelease } from "@/features/releases";

export function AppTopbar() {
  const team = useTeamWords();
  const user = useCurrentUser();
  // Conta so do Google: senha e duas etapas ficam no Google. Seguranca aparece
  // so para quem pode remover o proprio acesso, que fica no fim dela; a consulta
  // roda quando o menu abre.
  const googleOnly = useGoogleOnlyAccount();
  const [menuOpen, setMenuOpen] = useState(false);
  const canLeave = useCanLeaveSpace(googleOnly && menuOpen && !isDemoSpace(user.organizationId));
  const showSecurity = !googleOnly || canLeave;
  const { data: unit } = useUnit();
  const { data: organization, isError: orgError } = useOrganization();
  const router = useAppRouter();
  // Demonstracao no banco: troca de perfil entrando como o usuario dele.
  const demo = isDemoOrganization(user.organizationId);
  const [isSwitching, startSwitch] = useTransition();
  const onSwitchProfile = (profile: UserProfile) =>
    startSwitch(async () => {
      const result = await switchDemoProfileAction(profile);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      settingsService.hydrateTenant({
        organization: result.organization,
        unit: result.unit,
        user: result.user,
        categories: result.categories,
      });
      startNavigationProgress({ immediate: true });
      router.push(result.redirectTo);
      router.refresh();
    });
  // Respostas do suporte ainda nao lidas (so na conta real).
  const { data: supportUnread = 0 } = useSupportUnread(!isDemoSpace(user.organizationId));
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [accessEmailOpen, setAccessEmailOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [releaseNotesOpen, setReleaseNotesOpen] = useState(false);
  // Novidades ainda nao vistas: ponto discreto no avatar e no item (doc technical/27).
  const { hasUnseen: unseenRelease, markSeen: markReleaseSeen } = useUnseenRelease();
  // A versao no pe da sidebar tambem abre a gaveta.
  useEffect(() => onOpenReleaseNotes(() => setReleaseNotesOpen(true)), []);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 print:hidden">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-5" />

      <div className="flex min-w-0 items-center gap-2 text-xs font-medium sm:text-sm">
        <Building2 className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
        {/* Nome do espaco (o da configuracao inicial) e a unidade, quando tem. */}
        {organization || orgError ? (
          <span className="min-w-0 break-words leading-tight">
            {[organization?.name, unit?.name].filter(Boolean).join(" · ")}
          </span>
        ) : (
          <Skeleton className="h-4 w-32" aria-hidden />
        )}
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        {/* Botão de ajuda desativado temporariamente no header (mantido no menu do usuário):
        <Button type="button" variant="ghost" size="icon" onClick={() => openHelp()} aria-label="Abrir a ajuda" title="Ajuda">
          <CircleHelp className="size-4" />
        </Button>
        */}
        <RemindersBell />
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="size-8 rounded-full p-0"
              data-account-menu=""
            >
              <span className="sr-only">
                {supportUnread > 0
                  ? `Menu do usuário (${supportUnread} resposta do suporte)`
                  : unseenRelease
                    ? "Menu do usuário (novidades)"
                    : "Menu do usuário"}
              </span>
              <span className="relative" aria-hidden="true">
                <Avatar className="size-8">
                  <AvatarFallback className="bg-secondary text-xs font-medium">
                    {userInitials(user.name)}
                  </AvatarFallback>
                </Avatar>
                {supportUnread > 0 ? (
                  // Resposta do suporte: halo que pulsa devagar em volta da bolinha
                  // (some para quem prefere menos movimento).
                  <span className="absolute -top-0.5 -right-0.5 flex size-2.5" aria-hidden>
                    <span className="absolute inset-0 rounded-full bg-destructive/60 motion-safe:animate-[ping_2s_cubic-bezier(0,0,0.2,1)_infinite]" />
                    <span className="relative size-2.5 rounded-full border-2 border-background bg-destructive" />
                  </span>
                ) : unseenRelease ? (
                  <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-background bg-primary" aria-hidden />
                ) : null}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{user.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {userProfileLabel(user.profile, team.title)}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => setPreferencesOpen(true)}
              className="cursor-pointer"
            >
              <SlidersHorizontal className="size-4" />
              <span>Preferências</span>
            </DropdownMenuItem>
            {showSecurity ? (
              <DropdownMenuItem onSelect={() => setSecurityOpen(true)} className="cursor-pointer">
                <ShieldCheck className="size-4" />
                <span>Segurança</span>
              </DropdownMenuItem>
            ) : null}
            {/* Tambem para quem entra pelo Google: confirma com um codigo no Gmail. */}
            <DropdownMenuItem onSelect={() => setAccessEmailOpen(true)} className="cursor-pointer">
              <AtSign className="size-4" />
              <span>E-mail de acesso</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {/* Separados (15/12/2026): Ajuda e o passo a passo das telas; Fale com a gente, a equipe. */}
            <DropdownMenuItem onSelect={() => openHelp()} className="cursor-pointer">
              <CircleHelp className="size-4" />
              <span>Ajuda</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openSupport()} className="cursor-pointer">
              <LifeBuoy className="size-4" />
              <span>Fale com a gente</span>
              {supportUnread > 0 ? (
                <span className="ml-auto rounded-full bg-destructive px-1.5 text-[10px] font-semibold leading-4 text-destructive-foreground">
                  {supportUnread}
                </span>
              ) : null}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setReleaseNotesOpen(true)} className="cursor-pointer">
              <Sparkles className="size-4" />
              <span>Novidades</span>
              {unseenRelease ? <span className="ml-auto size-2 rounded-full bg-primary" aria-label="Novas" /> : null}
            </DropdownMenuItem>
            {/* Termos e privacidade sempre a mao (LGPD e revisao da Meta): as paginas publicas, em outra aba. */}
            <DropdownMenuItem asChild className="cursor-pointer">
              <a href="/terms" target="_blank" rel="noopener noreferrer">
                <FileText className="size-4" />
                <span>Termos de uso</span>
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="cursor-pointer">
              <a href="/privacy" target="_blank" rel="noopener noreferrer">
                <Lock className="size-4" />
                <span>Privacidade</span>
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />

            {demo ? (
              <>
                <DropdownMenuLabel className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
                  <Users className="size-3.5" />
                  Ver a demonstração como
                </DropdownMenuLabel>
                {DEMO_USERS.map((demoUser) => (
                  <DropdownMenuItem
                    key={demoUser.profile}
                    disabled={isSwitching || demoUser.profile === user.profile}
                    onSelect={() => onSwitchProfile(demoUser.profile)}
                    className="cursor-pointer items-start"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words">{demoUser.name}</span>
                      <span className="block break-words text-xs text-muted-foreground">
                        {userProfileLabel(demoUser.profile, team.title)}
                      </span>
                    </span>
                    {demoUser.profile === user.profile ? <Check className="mt-0.5 size-4" /> : null}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
              </>
            ) : null}

            <form action={signOut}>
              <DropdownMenuItem asChild variant="destructive">
                <button
                  type="submit"
                  onClick={() => {
                    resetAnalytics();
                    // Lista de ingressos guardada para usar sem internet sai junto (doc product/29).
                    void clearCheckInLists();
                  }}
                  className="w-full cursor-pointer"
                >
                  <LogOut />
                  Sair
                </button>
              </DropdownMenuItem>
            </form>
          </DropdownMenuContent>
        </DropdownMenu>
        <AccountMenuTip supportUnread={supportUnread} demo={isDemoSpace(user.organizationId)} />
      </div>
    </header>
    <UserPreferencesDialog open={preferencesOpen} onOpenChange={setPreferencesOpen} />
    <TwoFactorDialog
      open={securityOpen}
      onOpenChange={setSecurityOpen}
      // "Remover meu acesso" (doc product/24 §8.2): fora da demonstracao.
      onLeaveSpace={
        isDemoSpace(user.organizationId)
          ? undefined
          : () => {
              setSecurityOpen(false);
              setLeaveOpen(true);
            }
      }
    />
    <AccessEmailDialog open={accessEmailOpen} onOpenChange={setAccessEmailOpen} />
    <LeaveSpaceDialog open={leaveOpen} onOpenChange={setLeaveOpen} />
    <ReleaseNotesSheet open={releaseNotesOpen} onOpenChange={setReleaseNotesOpen} onSeen={markReleaseSeen} />
    </>
  );
}
