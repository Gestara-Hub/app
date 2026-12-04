import type { Metadata } from "next";
import { PrivacyPolicy } from "@/features/landing";

export const metadata: Metadata = {
  title: "Política de privacidade | GestaraHub",
  description: "Política de privacidade e tratamento de dados pessoais (LGPD) do GestaraHub.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return <PrivacyPolicy />;
}
