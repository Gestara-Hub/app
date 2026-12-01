import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { Providers } from "@/lib/providers";
import { Toaster } from "@/components/ui/sonner";
import { NavigationProgress } from "@/components/layout/navigation-progress";
import { AnalyticsConsentBanner } from "@/components/shared/analytics-consent-banner";
import { BrowserErrorReporter } from "@/features/auth/components/browser-error-reporter";
import appIcon from "@/assets/icon.svg";
import {
  GOOGLE_SITE_VERIFICATION,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_SEO_TITLE,
  SITE_URL,
} from "@/config/site";
import { PRE_PAINT_VIEW_MODE_SCRIPT } from "@/components/shared/list/view-mode-script";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `${SITE_NAME} | ${SITE_SEO_TITLE}`,
  description: SITE_DESCRIPTION,
  verification: GOOGLE_SITE_VERIFICATION ? { google: GOOGLE_SITE_VERIFICATION } : undefined,
  // O iPhone so aceita PNG na tela de inicio, em quadrado cheio (ele arredonda).
  icons: { icon: appIcon.src, shortcut: appIcon.src, apple: "/icons/apple-touch-icon.png" },
  // Aberto pela tela de inicio do iPhone: sem a barra do Safari (PWA, doc technical/10).
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
};

// Cor da barra do navegador e do sistema, igual ao fundo de cada tema.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0A" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        {/* Scripts de antes da pintura no comeco do <body>, nao no <head>
            (04/11/2026): extensoes do navegador injetam <script> no <head> antes
            de hidratar, e o React pareava o delas com o nosso primeiro script
            (erro de hidratacao). No <body> rodam do mesmo jeito antes do conteudo. */}
        {/* Tema antes da pintura. next/script com beforeInteractive (e nao <script>
            cru): o React 19 avisa quando um componente renderiza <script>, que no
            cliente nunca executa; o Next roda este antes de hidratar. */}
        <Script
          id="gh-theme-pre-paint"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            // So a cor de destaque (o resto do tema e fixo no CSS desde 31/10/2026).
            // Cor que nao existe mais fica no padrao: o CSS nao tem regra para ela.
            __html: `
              try {
                var raw = localStorage.getItem("gestarahub:theme-generator-state");
                var s = raw ? JSON.parse(raw) : null;
                var c = (s && s.themeColor) || localStorage.getItem("gestarahub:theme-color") || "zinc";
                document.documentElement.setAttribute("data-theme-color", c);
              } catch (_) {}
            `,
          }}
        />
        {/* Instalar o app (PWA): o navegador avisa uma vez so, logo ao carregar,
            antes do codigo do cartao chegar. Guarda o aviso aqui; o cartao
            (components/layout/install-app-prompt) le depois. */}
        <Script
          id="gh-install-capture"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              window.addEventListener("beforeinstallprompt", function (e) {
                e.preventDefault();
                window.__ghInstallPrompt = e;
                window.dispatchEvent(new Event("gh-install-available"));
              });
            `,
          }}
        />
        {/* Lista vs cards antes da pintura (skeleton certo, sem flicker). */}
        <Script
          id="gh-view-mode-pre-paint"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: PRE_PAINT_VIEW_MODE_SCRIPT }}
        />
        <Providers>
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          {children}
          <AnalyticsConsentBanner />
        </Providers>
        <Toaster position="top-center" richColors closeButton />
        {/* Erros do navegador em todas as telas, com ou sem login (25/11/2026; antes so no app logado). */}
        <BrowserErrorReporter />
      </body>
    </html>
  );
}
