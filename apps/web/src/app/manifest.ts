import type { MetadataRoute } from "next";
import { SITE_NAME, SITE_TAGLINE } from "@/config/site";

/**
 * Instalacao como app (PWA, 04/11/2026; doc technical/10). Os icones saem de
 * `assets/icon.svg` pelo gerador da marca: o comum com cantos arredondados, o
 * "maskable" com o G menor para caber no corte em circulo do Android, e o do
 * iPhone (`apple-touch-icon.png`, em `layout.tsx`) em quadrado cheio.
 * Abre na tela de abertura (`/launch`, 25/11/2026): a logo aparece na hora e o
 * Painel entra quando chegar; sem sessao, o proxy leva ao login.
 * Atalhos (20/12/2026): segurar o icone no Android mostra as tres tarefas do
 * dia a dia. O iPhone nao tem atalhos de PWA.
 */
const SHORTCUT_ICONS = [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }];

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: SITE_NAME,
    description: SITE_TAGLINE,
    lang: "pt-BR",
    start_url: "/launch",
    scope: "/",
    display: "standalone",
    background_color: "#18181B",
    theme_color: "#18181B",
    shortcuts: [
      { name: "Fazer chamada", short_name: "Chamada", description: "Aulas da semana", url: "/classes/calendar?view=list", icons: SHORTCUT_ICONS },
      { name: "Novo aluno", short_name: "Novo aluno", description: "Cadastrar um aluno", url: "/clients?new=1", icons: SHORTCUT_ICONS },
      { name: "Cobranças", short_name: "Cobranças", description: "Cobranças do mês", url: "/classes/billing", icons: SHORTCUT_ICONS },
    ],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
