import type { Metadata } from "next";

/**
 * Telas de autenticacao (login, convite, redefinicao de senha, 2FA): fora dos buscadores.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
