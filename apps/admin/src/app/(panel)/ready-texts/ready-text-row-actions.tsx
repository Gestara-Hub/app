"use client";

import { useRef } from "react";
import { MoreVertical } from "lucide-react";
import type { EmailIconState } from "@gestarahub/core/email-layouts";
import { ConfirmSubmit } from "@/components/shared/confirm-submit";
import { DrawerBody, FormDrawer } from "@/components/shared/form-drawer";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteReadyTextAction, duplicateReadyTextAction } from "./actions";
import { ReadyTextForm, ReadyTextPreview, type ReadyText } from "./ready-text-form";

const DRAWER_WIDTH = "sm:max-w-5xl";

/**
 * Menu ⋮ da linha. Padrão: ver e duplicar. Da equipe: editar, duplicar e
 * excluir (com confirmação). Os gatilhos ficam escondidos e o menu os aciona.
 */
export function ReadyTextRowActions({ text, icon }: { text: ReadyText; icon: EmailIconState }) {
  const openRef = useRef<HTMLSpanElement>(null);
  const duplicateRef = useRef<HTMLFormElement>(null);
  const deleteRef = useRef<HTMLSpanElement>(null);
  const press = (ref: React.RefObject<HTMLSpanElement | null>) => ref.current?.querySelector("button")?.click();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Ações de ${text.title}`}>
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onCloseAutoFocus={(event) => event.preventDefault()}>
          <DropdownMenuItem onSelect={() => setTimeout(() => press(openRef), 0)}>{text.isDefault ? "Ver" : "Editar"}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setTimeout(() => duplicateRef.current?.requestSubmit(), 0)}>Duplicar</DropdownMenuItem>
          {text.isDefault ? null : (
            <DropdownMenuItem variant="destructive" onSelect={() => setTimeout(() => press(deleteRef), 0)}>
              Excluir
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <span ref={openRef} className="hidden">
        <FormDrawer
          title={text.isDefault ? text.title : "Editar texto pronto"}
          description={text.isDefault ? "Texto padrão: não muda. Para adaptar, use Duplicar." : undefined}
          width={DRAWER_WIDTH}
          trigger={
            <Button type="button" tabIndex={-1} aria-hidden>
              Abrir
            </Button>
          }
        >
          {text.isDefault ? (
            <DrawerBody>
              <ReadyTextPreview kind={text.kind} subject={text.subject ?? ""} body={text.body} icon={icon} />
            </DrawerBody>
          ) : (
            <ReadyTextForm kind={text.kind} text={text} icon={icon} />
          )}
        </FormDrawer>
      </span>
      <form ref={duplicateRef} action={duplicateReadyTextAction} className="hidden">
        <input type="hidden" name="id" value={text.id} />
      </form>
      {text.isDefault ? null : (
        <form action={deleteReadyTextAction} className="hidden">
          <input type="hidden" name="id" value={text.id} />
          <span ref={deleteRef}>
            <ConfirmSubmit title="Excluir o texto pronto?" description={`"${text.title}" deixa de aparecer na lista. Isso não pode ser desfeito.`} confirmLabel="Excluir" destructive>
              Excluir
            </ConfirmSubmit>
          </span>
        </form>
      )}
    </>
  );
}
