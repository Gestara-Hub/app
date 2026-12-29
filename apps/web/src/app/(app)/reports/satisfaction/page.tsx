import { requirePermission } from "@/features/auth/require-permission";
import { SatisfactionView } from "@/features/communication";

/** Satisfacao dos alunos (doc product/37): proprietario e gerente. */
export default async function SatisfactionPage() {
  await requirePermission("communication:manage", "/reports/satisfaction");
  return <SatisfactionView />;
}
