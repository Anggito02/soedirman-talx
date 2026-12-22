"use client";

import { useState } from "react";
import { z } from "zod";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import { OPTIONAL_TABS, TAB_HINT, TAB_LABEL, type OptionalTab, type TabPrefs } from "@/lib/prefs/tabs";

const savedBody = z.object({ tabs: z.record(z.string(), z.boolean()) });

/**
 * Sakelar tab halaman rekaman di Pengaturan (docs/PLAN.md bagian 40). Tiap sakelar langsung disimpan di akun. Poin Kunci
 * dan Zona Berbahaya selalu tampil, jadi tidak ada sakelarnya.
 */
export function RecordingTabSettings({ initial }: { initial: TabPrefs }) {
  const t = useT();
  const [prefs, setPrefs] = useState(initial);
  const [busy, setBusy] = useState<OptionalTab | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(tab: OptionalTab, on: boolean) {
    setBusy(tab);
    setError(null);
    setPrefs((p) => ({ ...p, [tab]: on }));
    try {
      const response = await fetch("/api/pengaturan/tab-rekaman", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ [tab]: on }),
      });
      if (!response.ok) throw new Error();
      const body = savedBody.safeParse(await response.json().catch(() => null));
      if (body.success) setPrefs((p) => ({ ...p, ...body.data.tabs }));
    } catch {
      setPrefs((p) => ({ ...p, [tab]: !on }));
      setError(t("Pengaturan gagal disimpan. Coba lagi."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-background">
        {OPTIONAL_TABS.map((tab) => (
          <li key={tab}>
            <label className="flex cursor-pointer items-start justify-between gap-4 px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-kunyit">
              <span>
                <span className="flex items-center gap-2 font-bold text-nila-pekat">
                  {t(TAB_LABEL[tab])}
                  {busy === tab && <Spinner className="size-4" />}
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{t(TAB_HINT[tab])}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={prefs[tab]}
                disabled={busy !== null}
                onChange={(e) => void toggle(tab, e.target.checked)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-input transition-colors peer-checked:bg-nila-latar after:absolute after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
              />
            </label>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        {t("Poin Kunci dan Zona Berbahaya selalu tampil. Tab yang dimatikan hanya disembunyikan; isinya tetap disusun dan langsung ada saat dinyalakan lagi.")}
      </p>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
