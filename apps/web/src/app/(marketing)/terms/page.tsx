import type { Metadata } from "next";
import { TermsOfUse } from "@/features/landing";

export const metadata: Metadata = {
  title: "Termos de uso | GestaraHub",
  description: "Termos de uso do sistema de gestão de turmas, alunos e mensalidades GestaraHub.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return <TermsOfUse />;
}
