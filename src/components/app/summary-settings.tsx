"use client";

import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import { z } from "zod";

const savedBody = z.object({ autoSummary: z.boolean() });

/**
 * Sakelar "Buat summary otomatis" di halaman Pengaturan (docs/PLAN.md bagian 29). Disimpan di akun, jadi berlaku di
 * semua perangkat, untuk rekaman yang dibuat sesudahnya.
 */
export function SummarySettings({ initial }: { initial: boolean }) {
  const t = useT();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setBusy(true);
    setError(null);
    setOn(next);
    try {
      const response = await fetch("/api/pengaturan/summary", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ autoSummary: next }),
      });
      if (!response.ok) throw new Error();
      // Bila balasannya berbentuk lain, nilai yang dikirim tetap dipakai (penyimpanan sudah berhasil).
      const body = savedBody.safeParse(await response.json().catch(() => null));
      setOn(body.success ? body.data.autoSummary : next);
    } catch {
      setOn(!next);
      setError(t("Pengaturan gagal disimpan. Coba lagi."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-border bg-background px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kunyit">
        <span>
          <span className="flex items-center gap-2 font-bold text-nila-pekat">
            {t("Buat summary otomatis")}
            {busy && <Spinner className="size-4" />}
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {on
              ? t("Summary langsung disusun setelah transkrip selesai.")
              : t("Rekaman berhenti di \"Transkrip siap\". Periksa transkrip, nama pembicara, dan brain dulu, lalu klik \"Buat summary\".")}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={on}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-input transition-colors peer-checked:bg-nila-latar after:absolute after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
        />
      </label>
      <p className="text-sm text-muted-foreground">
        {t("Berlaku untuk rekaman baru, baik rekam langsung maupun upload. Menghemat jatah AI bila tidak semua rekaman perlu summary.")}
      </p>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
