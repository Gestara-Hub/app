import { ServicesView } from "@/features/services";
import { requirePermission } from "@/features/auth/require-permission";

export default async function ServicesPage() {
  await requirePermission("services:view", "/services");
  return <ServicesView />;
}
