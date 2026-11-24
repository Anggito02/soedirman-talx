"use client";

import { useT } from "@/lib/i18n/client";

/** Diumumkan ke pembaca layar saat kerangka halaman tampil. `label` adalah teks Indonesia; diterjemahkan di sini. */
export function LoadingAnnouncement({ label }: { label: string }) {
  const t = useT();
  return (
    <p role="status" className="sr-only">
      {t(label)}
    </p>
  );
}
