import type { Client } from "@gestarahub/contracts";
import { Badge } from "@/components/ui/badge";

/**
 * Selo "Pelo link" (doc product/34): o aluno ou o responsavel preencheu o
 * cadastro pelo link. A equipe completa turma e plano.
 */
export function SignupLinkBadge({ client }: { client: Pick<Client, "signupSource"> }) {
  if (client.signupSource !== "link") return null;
  return (
    <Badge variant="outline" className="text-muted-foreground" title="Cadastro preenchido pelo aluno ou pelo responsável">
      Pelo link
    </Badge>
  );
}
