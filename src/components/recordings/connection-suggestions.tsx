"use client";

import { Check, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { Suggestion } from "@/lib/connections/store";
import { useT } from "@/lib/i18n/client";


/**
 * Saran koneksi untuk pemilik rekaman (docs/PLAN.md bagian 11): "Rekaman ini membahas X yang juga ada di brain Y.
 * Hubungkan?" Menerima memasukkan rekaman ke brain itu; menolak disimpan supaya tidak disarankan lagi.
 */
export function ConnectionSuggestions({ recordingId, initial }: { recordingId: string; initial: Suggestion[] }) {
  const t = useT();
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [searching, setSearching] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search() {
    setError(null);
    setNote(null);
    setSearching(true);
    const response = await fetch(`/api/recordings/${recordingId}/suggestions`, { method: "POST" }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { suggestions?: Suggestion[]; error?: string } | null;
    setSearching(false);
    if (!response?.ok || !body?.suggestions) {
      setError(t(body?.error ?? "Saran koneksi gagal dicari. Coba lagi."));
      return;
    }
    setItems(body.suggestions);
    setNote(body.suggestions.length === 0 ? t("Belum ada brain lain yang membahas hal yang sama.") : null);
  }

  async function decide(item: Suggestion, status: "accepted" | "rejected") {
    setError(null);
    setDeciding(item.id);
    const response = await fetch(`/api/suggestions/${item.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    setDeciding(null);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(t(body?.error ?? "Saran gagal diputuskan. Coba lagi."));
      return;
    }
    setItems((current) => current.filter((i) => i.id !== item.id));
    setNote(status === "accepted" ? t("Rekaman dimasukkan ke brain {v0}.", { v0: item.brainName }) : t("Saran disembunyikan dan tidak akan muncul lagi."));
    if (status === "accepted") router.refresh();
  }

  return (
    <section aria-labelledby="saran-koneksi" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="saran-koneksi" className="text-xl font-bold text-nila-pekat">
            {t("Saran koneksi")}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {t("Brain lain milikmu atau timmu yang membahas hal yang sama. Hanya kamu yang melihat saran ini.")}</p>
        </div>
        <Button variant="outline" className="h-10 gap-2 bg-card px-4" onClick={() => void search()} disabled={searching || deciding !== null}>
          {searching ? <Spinner /> : <Search className="size-4" aria-hidden="true" />}
          {searching ? t("Mencari…") : t("Cari saran koneksi")}
        </Button>
      </div>

      {items.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card px-5 py-4">
              <p className="leading-relaxed text-nila-pekat">
                {t("Rekaman ini membahas")}{" "}<span className="font-bold">{item.topic}</span> {t("yang juga ada di brain")}{" "}
                <span className="font-bold">{item.brainName}</span>
                {item.brainType === "collective" ? t(" (bersama tim)") : ""}{t(". Hubungkan?")}</p>
              <p className="text-sm leading-relaxed text-muted-foreground">{item.reason}</p>
              <div className="flex flex-wrap gap-2">
                <Button className="h-9 gap-1.5 px-3.5" onClick={() => void decide(item, "accepted")} disabled={deciding !== null || searching}>
                  {deciding === item.id ? <Spinner /> : <Check className="size-4" aria-hidden="true" />}
                  {t("Hubungkan")}</Button>
                <Button
                  variant="ghost"
                  className="h-9 gap-1.5 px-3 text-muted-foreground"
                  onClick={() => void decide(item, "rejected")}
                  disabled={deciding !== null || searching}
                >
                  <X className="size-4" aria-hidden="true" />
                  {t("Tolak")}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p role="status" className="text-sm text-muted-foreground">
        {note ?? (items.length === 0 && !searching ? t("Saran muncul otomatis setelah rekaman selesai diproses.") : "")}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
