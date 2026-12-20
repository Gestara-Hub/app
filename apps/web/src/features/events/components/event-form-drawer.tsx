"use client";

import type { EventView } from "@gestarahub/contracts";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useDialogPresence } from "@/lib/use-dialog-presence";
import { useRetainedValue } from "@/lib/use-retained-value";
import { EventForm } from "./event-form";
import { FormDrawerHeader } from "@/components/shared/form-drawer";

interface EventFormDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event?: EventView;
  onCreated?: (created: EventView) => void;
  /** Evento novo ja com o nome (vindo da Ajuda). */
  initialName?: string;
}

/** Drawer lateral de criacao e edicao de evento (doc product/29 §Telas). */
export function EventFormDrawer({ open, onOpenChange, event: eventProp, onCreated, initialName }: EventFormDrawerProps) {
  const event = useRetainedValue(eventProp);
  const present = useDialogPresence(open);
  const isEdit = Boolean(eventProp);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl sm:max-w-xl md:max-w-2xl"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <FormDrawerHeader title={isEdit ? "Editar evento" : "Novo evento"} description={isEdit ? "Atualize os dados, os dias e a cobrança do evento." : "Seminário, workshop ou aulão com datas fechadas."} />
        {present ? (
          <EventForm
            key={event?.id ?? "new"}
            event={isEdit ? (event ?? undefined) : undefined}
            initialName={isEdit ? undefined : initialName}
            onSuccess={(saved) => {
              onOpenChange(false);
              if (!isEdit && onCreated) onCreated(saved);
            }}
            onCancel={() => onOpenChange(false)}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
