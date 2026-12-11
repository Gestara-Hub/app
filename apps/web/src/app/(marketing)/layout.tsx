import type { ReactNode } from "react";
import { instagramHandleOf } from "@gestarahub/contracts";
import { PlatformContactProvider } from "@/lib/platform-contact";
import { platformTexts } from "@/services/server/platformSwitches";

/**
 * Paginas do site e publicas: o contato (e-mail de suporte, Instagram) vem do
 * painel admin (10/12/2026). As paginas estaticas (Termos, Privacidade, areas)
 * refazem a cada 5 minutos para pegar a troca.
 */
export const revalidate = 300;

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const texts = await platformTexts();
  const instagramUrl = texts["contact.instagram_url"];
  return (
    <PlatformContactProvider
      value={{ supportEmail: texts["contact.support_email"], instagramUrl, instagramHandle: instagramHandleOf(instagramUrl) }}
    >
      {children}
    </PlatformContactProvider>
  );
}
