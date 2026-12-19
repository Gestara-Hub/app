"use client";

import type { ComponentProps, ReactNode } from "react";
import { SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const WIDTH = {
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  xl: "sm:max-w-xl",
  wide: "sm:max-w-xl md:max-w-2xl lg:max-w-3xl",
} as const;

export type FormDrawerWidth = keyof typeof WIDTH;

/**
 * Casca das gavetas de formulário (doc frontend/07 §2): abre à direita, ocupa a altura toda,
 * cabeçalho e rodapé fixos e os campos rolam no meio (`DialogBody`). Use dentro de `<Sheet>`.
 */
export function FormDrawerContent({
  width = "md",
  className,
  ...props
}: Omit<ComponentProps<typeof SheetContent>, "side"> & { width?: FormDrawerWidth }) {
  return (
    <SheetContent
      side="right"
      className={cn(
        "flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/60 p-0 shadow-2xl",
        WIDTH[width],
        className,
      )}
      {...props}
    />
  );
}

/** Cabeçalho fixo da gaveta: título e, se houver, uma linha de descrição. */
export function FormDrawerHeader({
  title,
  description,
  children,
  className,
}: {
  title: ReactNode;
  /** Mesmo vazia, fica no lugar: a gaveta continua com descrição para o leitor de tela. */
  description?: ReactNode;
  /** Conteúdo extra abaixo da descrição (selo, resumo). */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <SheetHeader className={cn("shrink-0 border-b border-border/40 p-6 pb-4 pr-16 text-left", className)}>
      <SheetTitle className="text-lg font-semibold text-foreground">{title}</SheetTitle>
      {description !== undefined ? (
        <SheetDescription className="text-sm text-muted-foreground">{description}</SheetDescription>
      ) : null}
      {children}
    </SheetHeader>
  );
}
