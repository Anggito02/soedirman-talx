"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { DETAIL_LABEL, DETAIL_LEVELS, type DetailLevel, type SummaryPrefs } from "@/lib/prefs/schemas";

/** Preferensi summary di Main Brain: seberapa rinci dan apa yang diutamakan. Berlaku untuk summary yang disusun sesudahnya. */
export function SummaryPrefsPanel({ brainId, prefs }: { brainId: string; prefs: SummaryPrefs }) {
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    setSaved(false);
    setPending(true);
    const response = await fetch(`/api/brains/${brainId}/prefs`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        detail: String(data.get("detail") ?? "sedang"),
        fokus: String(data.get("fokus") ?? ""),
        dikuasai: String(data.get("dikuasai") ?? ""),
      }),
    }).catch(() => null);
    setPending(false);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Preferensi tidak bisa disimpan. Coba lagi.");
      return;
    }
    setSaved(true);
  }

  return (
    <section aria-labelledby="preferensi-summary" className="flex flex-col gap-4">
      <div>
        <h2 id="preferensi-summary" className="text-xl font-bold text-nila-pekat">
          Preferensi summary
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Atur seberapa rinci summary dan apa yang diutamakan. Berlaku untuk rekaman yang diproses dan summary brain
          yang disusun sesudah ini; yang sudah ada tidak berubah.
        </p>
      </div>
      <form onSubmit={save} onChange={() => setSaved(false)} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold text-nila-pekat">Tingkat detail</legend>
          {DETAIL_LEVELS.map((level: DetailLevel) => (
            <label key={level} className="inline-flex items-center gap-2 text-[15px]">
              <input type="radio" name="detail" value={level} defaultChecked={prefs.detail === level} className="accent-[var(--nila)]" />
              {DETAIL_LABEL[level]}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="prefs-fokus">Yang ingin diutamakan (boleh kosong)</Label>
          <textarea
            id="prefs-fokus"
            name="fokus"
            defaultValue={prefs.fokus}
            rows={2}
            maxLength={300}
            placeholder="Contoh: keputusan dan angka anggaran"
            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-[15px]"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="prefs-dikuasai">Profil pengetahuan: yang sudah saya kuasai (boleh kosong)</Label>
          <textarea
            id="prefs-dikuasai"
            name="dikuasai"
            defaultValue={prefs.dikuasai}
            rows={3}
            maxLength={600}
            aria-describedby="prefs-dikuasai-hint"
            placeholder="Contoh: dasar machine learning, istilah anggaran desa, bahasa Jawa ngoko"
            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-[15px]"
          />
          <p id="prefs-dikuasai-hint" className="text-sm text-muted-foreground">
            Istilah dan konsep ini tidak akan dijelaskan ulang di summary.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" className="h-10 gap-2 px-4" disabled={pending}>
            {pending && <Spinner />}
            Simpan preferensi
          </Button>
          {saved && (
            <p role="status" className="text-sm text-muted-foreground">
              Tersimpan.
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
