import { ListContainer, ListRow } from "@/components/shared/list";
import { SectionHeading } from "@/components/shared/fact-list";
import { listSpaceUsers } from "@/lib/server/user-two-factor";
import { ExportDrawer } from "./export-drawer";
import {
  ChangeUserAccessEmailForm,
  FinishSpacePurgeForm,
  BlockSpaceForAbuseForm,
  InactivateSpaceForm,
  PurgeSpaceForm,
  ReactivateSpaceForm,
  ResetUserTwoFactorForm,
  ScheduleAbusePurgeForm,
} from "./plan-forms";

/** Dia em Brasilia ("29/12/2026"). */
function formatDay(date: Date): string {
  return date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/** Aba "Dados e LGPD": exportar os dados do espaco e inativar/reativar (so o proprietario chega aqui). */
const PROFILE_LABEL: Record<string, string> = { owner: "Proprietário", manager: "Gerente", attendant: "Atendente", professional: "Profissional" };

export async function DataTab({
  space,
}: {
  space: {
    id: string;
    name: string;
    status: string;
    deletion: { due: boolean } | null;
    abuse: { purgeAfter: Date | null; due: boolean } | null;
  };
}) {
  // Excluido de vez: so "Terminar a exclusao" (arquivos e logins que ficaram).
  if (space.status === "deleted") {
    return (
      <section>
        <SectionHeading title="Espaço excluído de vez" description="Os dados foram apagados ou anonimizados. Tudo fica registrado na auditoria do painel." />
        <ListContainer>
          <FinishSpacePurgeForm spaceId={space.id} />
        </ListContainer>
      </section>
    );
  }
  const purgeDue = Boolean(space.deletion?.due) || Boolean(space.abuse?.due);
  // Exclusao agendada pelo dono: reativar desfaz o pedido (migracao 123).
  const inactive = space.status === "inactive" || space.status === "deletion_scheduled";
  const spaceUsers = await listSpaceUsers(space.id);
  // Trocar o e-mail: quem ja tem login (convite aceito).
  const loginUsers = spaceUsers
    .filter((u) => u.authUserId)
    .map((u) => ({ id: u.userId, label: `${u.name} (${PROFILE_LABEL[u.profile] ?? u.profile})` }));
  const users = spaceUsers
    .filter((u) => u.authUserId && (u.app || u.email2fa))
    .map((u) => ({
      id: u.userId,
      label: `${u.name} (${PROFILE_LABEL[u.profile] ?? u.profile}) · ${[u.app ? "aplicativo" : null, u.email2fa ? "e-mail" : null].filter(Boolean).join(" e ")}`,
    }));
  return (
    <div className="space-y-6">
      <section>
        <SectionHeading title="Dados do titular" description="Tudo o que for feito aqui fica registrado na auditoria do painel." />
        <ListContainer>
          <ListRow actions={<ExportDrawer spaceId={space.id} />}>
            <p className="font-medium">Exportar os dados do espaço</p>
            <p className="min-w-0 break-words text-sm text-muted-foreground">Para pedidos de acesso ou portabilidade. Sem senhas nem chaves.</p>
          </ListRow>
          {users.length > 0 ? (
            <ResetUserTwoFactorForm spaceId={space.id} users={users} />
          ) : (
            <ListRow>
              <p className="font-medium">Reiniciar a verificação em duas etapas de uma pessoa</p>
              <p className="min-w-0 break-words text-sm text-muted-foreground">Ninguém deste espaço usa a verificação em duas etapas hoje.</p>
            </ListRow>
          )}
          {loginUsers.length > 0 ? <ChangeUserAccessEmailForm spaceId={space.id} users={loginUsers} /> : null}
        </ListContainer>
      </section>
      <section>
        <SectionHeading title="Acesso ao espaço" />
        <ListContainer>
          {inactive ? <ReactivateSpaceForm spaceId={space.id} /> : <InactivateSpaceForm spaceId={space.id} />}
          {/* Abuso (22/12/2026): bloquear, depois agendar a exclusao de 7 dias, depois "Excluir de vez". */}
          {!space.abuse ? <BlockSpaceForAbuseForm spaceId={space.id} /> : null}
          {space.abuse && !space.abuse.purgeAfter ? <ScheduleAbusePurgeForm spaceId={space.id} /> : null}
          {space.abuse?.purgeAfter && !space.abuse.due ? (
            <ListRow>
              <p className="font-medium">Exclusão agendada</p>
              <p className="min-w-0 break-words text-sm text-muted-foreground">
                &quot;Excluir de vez&quot; aparece aqui a partir de {formatDay(space.abuse.purgeAfter)}. Até lá, a prova fica guardada. Reativar desfaz.
              </p>
            </ListRow>
          ) : null}
          {purgeDue ? <PurgeSpaceForm spaceId={space.id} spaceName={space.name} abuse={Boolean(space.abuse?.due)} /> : null}
        </ListContainer>
      </section>
    </div>
  );
}
