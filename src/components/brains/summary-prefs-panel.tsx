"use client";

import { Check } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { DETAIL_LABEL, DETAIL_LEVELS, type DetailLevel, type SummaryPrefs } from "@/lib/prefs/schemas";
import { useT } from "@/lib/i18n/client";


const FOKUS_MAX = 300;
const DIKUASAI_MAX = 600;

/** "Ringkas: hanya yang terpenting" menjadi judul dan keterangan pilihan. */
function splitLabel(level: DetailLevel): { title: string; note: string } {
  const [title, ...rest] = DETAIL_LABEL[level].split(":");
  return { title: title.trim(), note: rest.join(":").trim() };
}

const textareaClass =
  "w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-[15px] leading-relaxed placeholder:text-muted-foreground/80 focus-visible:border-nila focus-visible:ring-2 focus-visible:ring-nila/25 focus-visible:outline-none";

function Counter({ id, value, max }: { id: string; value: number; max: number }) {
  return (
    <span id={id} className={value > max * 0.9 ? "text-accent-foreground" : undefined}>
      {value}/{max}
    </span>
  );
}

/** Preferensi summary di Main Brain: seberapa rinci dan apa yang diutamakan. Berlaku untuk summary yang disusun sesudahnya. */
export function SummaryPrefsPanel({ brainId, prefs }: { brainId: string; prefs: SummaryPrefs }) {
  const t = useT();
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fokusLength, setFokusLength] = useState(prefs.fokus.length);
  const [dikuasaiLength, setDikuasaiLength] = useState(prefs.dikuasai.length);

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
      setError(t(body?.error ?? "Preferensi tidak bisa disimpan. Coba lagi."));
      return;
    }
    setSaved(true);
  }

  return (
    <section aria-labelledby="preferensi-summary" className="flex flex-col gap-4">
      <div>
        <h2 id="preferensi-summary" className="text-xl font-bold text-nila-pekat">
          {t("Preferensi summary")}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {t("Berlaku untuk rekaman yang diproses dan summary brain yang disusun sesudah ini. Summary yang sudah ada tidak berubah.")}</p>
      </div>
      <form
        onSubmit={save}
        onChange={() => setSaved(false)}
        className="overflow-hidden rounded-2xl border border-border bg-card"
      >
        <fieldset className="flex flex-col gap-3 px-5 pt-5 pb-6 sm:px-6">
          <legend className="contents">
            <span className="font-bold text-nila-pekat">{t("Tingkat detail")}</span>
          </legend>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {DETAIL_LEVELS.map((level: DetailLevel) => {
              const { title, note } = splitLabel(level);
              return (
                <label
                  key={level}
                  className="group relative flex cursor-pointer flex-col gap-0.5 rounded-xl border border-border bg-background px-4 py-3 transition-colors hover:border-nila/50 has-[:checked]:border-nila has-[:checked]:bg-secondary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kunyit"
                >
                  <input type="radio" name="detail" value={level} defaultChecked={prefs.detail === level} className="sr-only" />
                  <span className="flex items-center justify-between gap-2 font-bold text-nila-pekat">
                    {title}
                    <span className="inline-flex size-5 items-center justify-center rounded-full border border-input bg-card group-has-[:checked]:border-nila group-has-[:checked]:bg-nila-latar">
                      <Check className="size-3 text-white opacity-0 group-has-[:checked]:opacity-100" aria-hidden="true" />
                    </span>
                  </span>
                  {note && <span className="text-sm text-muted-foreground">{note}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-5 border-t border-border px-5 py-6 sm:px-6 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="prefs-fokus" className="font-bold text-nila-pekat">
              {t("Yang ingin diutamakan")}</Label>
            <textarea
              id="prefs-fokus"
              name="fokus"
              defaultValue={prefs.fokus}
              rows={4}
              maxLength={FOKUS_MAX}
              aria-describedby="prefs-fokus-hint prefs-fokus-count"
              onInput={(event) => setFokusLength(event.currentTarget.value.length)}
              placeholder={t("Contoh: keputusan dan angka anggaran")}
              className={textareaClass}
            />
            <div className="flex items-start justify-between gap-3 text-xs text-muted-foreground">
              <p id="prefs-fokus-hint">{t("Bagian yang dibahas lebih dulu dan lebih rinci. Boleh kosong.")}</p>
              <Counter id="prefs-fokus-count" value={fokusLength} max={FOKUS_MAX} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="prefs-dikuasai" className="font-bold text-nila-pekat">
              {t("Yang sudah saya kuasai")}</Label>
            <textarea
              id="prefs-dikuasai"
              name="dikuasai"
              defaultValue={prefs.dikuasai}
              rows={4}
              maxLength={DIKUASAI_MAX}
              aria-describedby="prefs-dikuasai-hint prefs-dikuasai-count"
              onInput={(event) => setDikuasaiLength(event.currentTarget.value.length)}
              placeholder={t("Contoh: dasar machine learning, istilah anggaran desa, bahasa Jawa ngoko")}
              className={textareaClass}
            />
            <div className="flex items-start justify-between gap-3 text-xs text-muted-foreground">
              <p id="prefs-dikuasai-hint">{t("Istilah dan konsep ini tidak akan dijelaskan ulang di summary. Boleh kosong.")}</p>
              <Counter id="prefs-dikuasai-count" value={dikuasaiLength} max={DIKUASAI_MAX} />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-border bg-background/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:gap-4 sm:px-6">
          <p role="status" className="text-sm text-muted-foreground sm:mr-auto">
            {saved && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-daun">
                <Check className="size-4" aria-hidden="true" />
                {t("Preferensi tersimpan.")}</span>
            )}
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive sm:mr-auto">
              {error}
            </p>
          )}
          <Button type="submit" className="h-10 w-fit gap-2 px-5" disabled={pending}>
            {pending && <Spinner />}
            {t("Simpan preferensi")}</Button>
        </div>
      </form>
    </section>
  );
}
