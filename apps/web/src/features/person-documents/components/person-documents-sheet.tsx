"use client";

import type { Id, PersonDocumentOwnerKind } from "@gestarahub/contracts";
import { DialogBody } from "@/components/ui/dialog";
import { Sheet } from "@/components/ui/sheet";
import { useRetainedValue } from "@/lib/use-retained-value";
import { PersonDocumentsPanel } from "./person-documents-panel";
import { FormDrawerContent, FormDrawerHeader } from "@/components/shared/form-drawer";

/** Documentos numa gaveta, para quem nao tem ficha propria (instrutor, pelo menu da linha). */
export function PersonDocumentsSheet({
  owner: ownerProp,
  ownerKind,
  canManage,
  onOpenChange,
}: {
  owner: { id: Id; name: string } | null;
  ownerKind: PersonDocumentOwnerKind;
  canManage: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const owner = useRetainedValue(ownerProp);
  return (
    <Sheet open={Boolean(ownerProp)} onOpenChange={onOpenChange}>
      <FormDrawerContent width="lg"
      >
        <FormDrawerHeader title="Documentos" description={owner?.name} />
        <DialogBody>
          {owner ? (
            <PersonDocumentsPanel ownerKind={ownerKind} ownerId={owner.id} ownerName={owner.name} canManage={canManage} />
          ) : null}
        </DialogBody>
      </FormDrawerContent>
    </Sheet>
  );
}
