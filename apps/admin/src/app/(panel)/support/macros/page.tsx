import { redirect } from "next/navigation";

/** As respostas prontas viraram "Textos prontos" (15/12/2026): o endereço antigo leva para a aba delas. */
export default function MacrosPage(): never {
  redirect("/ready-texts?tab=support_reply");
}
