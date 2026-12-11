"use client";

import { createContext, useContext, type ReactNode } from "react";
import { instagramHandleOf, platformTextDef } from "@gestarahub/contracts";

/**
 * Contato do produto (e-mail de suporte e Instagram) editavel no painel admin
 * (10/12/2026). A pagina do servidor le `platformTexts()` e passa aqui; sem o
 * provedor (testes, telas fora do site), valem os padroes do codigo.
 */
export interface PlatformContact {
  supportEmail: string;
  instagramUrl: string;
  instagramHandle: string;
}

const defaultInstagram = platformTextDef("contact.instagram_url").defaultValue;

export const DEFAULT_PLATFORM_CONTACT: PlatformContact = {
  supportEmail: platformTextDef("contact.support_email").defaultValue,
  instagramUrl: defaultInstagram,
  instagramHandle: instagramHandleOf(defaultInstagram),
};

const PlatformContactContext = createContext<PlatformContact>(DEFAULT_PLATFORM_CONTACT);

export function PlatformContactProvider({ value, children }: { value: PlatformContact; children: ReactNode }) {
  return <PlatformContactContext.Provider value={value}>{children}</PlatformContactContext.Provider>;
}

export function usePlatformContact(): PlatformContact {
  return useContext(PlatformContactContext);
}
