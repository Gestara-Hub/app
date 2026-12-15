"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/queryKeys";
import { getLeaveSpaceInfoAction } from "@/services/users/leaveSpaceActions";
import { useCurrentUser } from "../session-provider";

/**
 * A pessoa pode remover o proprio acesso ("Remover meu acesso", doc product/24
 * §8.2)? O unico proprietario nao: para ele a opcao nem aparece (o caminho e
 * "Excluir o espaço"). O servidor confere de novo na hora de remover.
 */
export function useCanLeaveSpace(enabled: boolean): boolean {
  const user = useCurrentUser();
  const { data } = useQuery({
    queryKey: queryKeys.leaveSpace.info(user.id),
    queryFn: () => getLeaveSpaceInfoAction(),
    enabled,
  });
  return Boolean(data && !data.blockedReason);
}
