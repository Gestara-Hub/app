import { redirect } from "next/navigation";
import { getCurrentUser } from "@/features/auth/get-current-user";
import { getOrganizationTier } from "@/features/auth/get-subscription-tier";
import { organizationModelById } from "@/mocks/store";
import { SessionProvider } from "@/features/auth/session-provider";
import { SupportHost } from "@/features/support/components/support-host";

export default async function SetupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?from=/setup");

  const model = organizationModelById(user.organizationId) ?? "classes";
  const tier = await getOrganizationTier(user);

  return (
    <SessionProvider user={user} model={model} tier={tier}>
      {/* Quem chega pelo botão "Fale com a gente" do e-mail sem ter terminado a configuração. */}
      <SupportHost />
      <div className="min-h-screen bg-background text-foreground">
        {children}
      </div>
    </SessionProvider>
  );
}
