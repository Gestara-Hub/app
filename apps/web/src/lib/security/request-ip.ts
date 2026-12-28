import { headers } from "next/headers";

/** Endereco de quem fez a requisicao. O da Vercel vem primeiro: o navegador nao consegue forjar. */
export async function requestIp(): Promise<string | undefined> {
  try {
    const list = await headers();
    const raw = list.get("x-vercel-forwarded-for") ?? list.get("x-forwarded-for") ?? list.get("x-real-ip");
    return raw?.split(",")[0]?.trim() || undefined;
  } catch {
    return undefined;
  }
}
