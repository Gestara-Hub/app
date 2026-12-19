import { DashboardView } from "@/features/dashboard";
import { requirePermission } from "@/features/auth/require-permission";

export default async function DashboardPage() {
  await requirePermission("dashboard:view", "/dashboard");
  return <DashboardView />;
}
