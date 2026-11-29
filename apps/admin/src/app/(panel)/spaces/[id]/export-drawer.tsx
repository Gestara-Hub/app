"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Download } from "lucide-react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { TextArea } from "@/components/form";
import { DrawerBody, DrawerFooter, FormDrawer, useDrawerClose } from "@/components/shared/form-drawer";
import { Button } from "@/components/ui/button";
import { reasonField } from "@/lib/form-schemas";

const exportSchema = z.object({ reason: reasonField });

/** Exportar os dados do espaço: a gaveta pede o motivo e baixa o arquivo (envio direto à rota, que registra). */
export function ExportDrawer({ spaceId }: { spaceId: string }) {
  return (
    <FormDrawer
      title="Exportar os dados do espaço"
      description="Arquivo com o cadastro e a operação do espaço (alunos, turmas, cobranças...), sem senhas nem chaves. Para pedidos de acesso ou portabilidade do titular. Fica registrado."
      trigger={
        <Button variant="outline">
          <Download /> Exportar
        </Button>
      }
    >
      <ExportForm spaceId={spaceId} />
    </FormDrawer>
  );
}

function ExportForm({ spaceId }: { spaceId: string }) {
  const close = useDrawerClose();
  const form = useForm<z.input<typeof exportSchema>, unknown, z.output<typeof exportSchema>>({
    resolver: zodResolver(exportSchema),
    defaultValues: { reason: "" },
  });
  // Confere o motivo no navegador (erro abaixo do campo, com foco) e so entao
  // envia direto a rota, que baixa o arquivo e registra.
  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const formEl = event.currentTarget;
    void form.handleSubmit(() => {
      formEl.submit();
      window.setTimeout(close, 400);
    })(event);
  };
  return (
    <FormProvider {...form}>
      <form action={`/spaces/${spaceId}/export`} method="post" onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
        <DrawerBody>
          <TextArea name="reason" id="export-reason" label="Motivo (fica registrado)" required rows={3} maxLength={300} />
        </DrawerBody>
        <DrawerFooter submitLabel="Baixar arquivo" pending={false} />
      </form>
    </FormProvider>
  );
}
