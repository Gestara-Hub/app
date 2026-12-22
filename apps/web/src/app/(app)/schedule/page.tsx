import { AgendaView } from "@/features/appointments";
import { requirePermission } from "@/features/auth/require-permission";

export default async function SchedulePage() {
  await requirePermission("schedule:view", "/schedule");
  return <AgendaView />;
}
