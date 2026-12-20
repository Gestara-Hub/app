"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { canShareNatively, loadShareFile, shareNatively, type ShareContent, type ShareFile } from "@/lib/share";

interface ShareButtonProps {
  content: ShareContent;
  /** Ingresso, comprovante: vai como arquivo quando o aparelho aceita. */
  file?: ShareFile;
  label?: string;
  variant?: "default" | "outline" | "ghost";
  className?: string;
}

const subscribe = () => () => {};

/**
 * "Compartilhar" pelo menu do celular (doc technical/10). So aparece onde o
 * aparelho tem esse menu; nos outros ficam o Copiar e o WhatsApp de cada tela.
 * O arquivo e baixado antes do toque: o iPhone so abre o menu logo apos o toque.
 * Se o menu falhar, copia o link.
 */
export function ShareButton({ content, file, label = "Compartilhar", variant = "outline", className }: ShareButtonProps) {
  const supported = useSyncExternalStore(subscribe, canShareNatively, () => false);
  const [loaded, setLoaded] = useState<File | null>(null);
  const fileUrl = file?.url;
  const fileName = file?.name;
  const fileType = file?.type;

  useEffect(() => {
    if (!supported || !fileUrl || !fileName || !fileType) return;
    let alive = true;
    void loadShareFile({ url: fileUrl, name: fileName, type: fileType }).then((f) => {
      if (alive) setLoaded(f);
    });
    return () => {
      alive = false;
    };
  }, [supported, fileUrl, fileName, fileType]);

  if (!supported) return null;

  const share = async () => {
    const outcome = await shareNatively(content, loaded);
    if (outcome !== "failed" || !content.url) return;
    try {
      await navigator.clipboard.writeText(content.url);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não foi possível compartilhar. Copie o link.");
    }
  };

  return (
    <Button type="button" variant={variant} className={className} onClick={() => void share()}>
      <Share className="size-4" aria-hidden />
      {label}
    </Button>
  );
}
