"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

interface Pending {
  message: string;
  confirmLabel: string;
  destructive: boolean;
}

/**
 * Konfirmasi dengan dialog aplikasi, pengganti `window.confirm` (temuan LOW release-gate bagian 35): mengikuti tema dan
 * bahasa antarmuka, dan bisa dipakai di dalam dialog lain. Pasang `element` sekali di komponen pemakainya.
 *
 *   const [confirm, element] = useConfirm();
 *   if (await confirm(t("Hapus ini?"), { confirmLabel: t("Hapus"), destructive: true })) …
 */
export function useConfirm(): [
  (message: string, options: { confirmLabel: string; destructive?: boolean }) => Promise<boolean>,
  ReactNode,
] {
  const t = useT();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  // Penyelesai pertanyaan yang sedang terbuka. Setiap pertanyaan selalu dijawab, paling lambat dengan "tidak" (temuan
  // MEDIUM release-gate bagian 38): saat ditimpa pertanyaan baru, saat dialog ditutup browser, atau saat dilepas.
  const resolver = useRef<((answer: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(value);
  }, []);

  const confirm = useCallback(
    (message: string, options: { confirmLabel: string; destructive?: boolean }) =>
      new Promise<boolean>((resolve) => {
        settle(false);
        resolver.current = resolve;
        setPending({ message, confirmLabel: options.confirmLabel, destructive: options.destructive ?? false });
      }),
    [settle],
  );

  useEffect(() => () => settle(false), [settle]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (pending && !el.open) el.showModal();
    if (!pending && el.open) el.close();
  }, [pending]);

  const answer = (value: boolean) => {
    settle(value);
    setPending(null);
  };

  const element = (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        answer(false);
      }}
      onClose={() => {
        // Ditutup browser tanpa lewat tombol: dianggap batal.
        if (resolver.current) answer(false);
      }}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-border bg-popover p-5 text-popover-foreground shadow-xl backdrop:bg-black/50"
    >
      <p id={id} className="leading-relaxed">
        {pending?.message}
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="outline" className="h-11 px-4 sm:h-10" onClick={() => answer(false)} autoFocus>
          {t("Batal")}
        </Button>
        <Button variant={pending?.destructive ? "destructive" : "default"} className="h-11 px-4 sm:h-10" onClick={() => answer(true)}>
          {pending?.confirmLabel}
        </Button>
      </div>
    </dialog>
  );
  return [confirm, element];
}
