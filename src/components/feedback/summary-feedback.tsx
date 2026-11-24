"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { FeedbackInfo } from "@/lib/feedback/queries";
import { useT } from "@/lib/i18n/client";


/**
 * Penilaian singkat atas sebuah summary: "Berguna" atau "Kurang" dengan catatan. Penilaian dipakai untuk
 * membandingkan perubahan instruksi AI (docs/PLAN.md bagian 9) dan tidak mengubah summary yang sudah ada.
 */
export function SummaryFeedback({ endpoint, initial }: { endpoint: string; initial: FeedbackInfo | null }) {
  const t = useT();
  const [saved, setSaved] = useState<FeedbackInfo | null>(initial);
  const [choosing, setChoosing] = useState<1 | -1 | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const badButton = useRef<HTMLButtonElement>(null);
  const wasChoosing = useRef(false);

  useEffect(() => {
    if (wasChoosing.current && choosing === null) badButton.current?.focus();
    wasChoosing.current = choosing !== null;
  }, [choosing]);

  async function send(rating: 1 | -1, note: string) {
    setError(null);
    setPending(true);
    const response = await fetch(endpoint, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rating, note }),
    }).catch(() => null);
    setPending(false);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(t(body?.error ?? "Penilaian tidak bisa disimpan. Coba lagi."));
      return;
    }
    setSaved({ rating, note: note.trim() || null });
    setChoosing(null);
  }

  function onNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (choosing === null) return;
    void send(choosing, String(new FormData(event.currentTarget).get("note") ?? ""));
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-semibold text-nila-pekat">{t("Apakah summary ini berguna?")}</p>
        <div className="flex gap-2" role="group" aria-label={t("Nilai summary")}>
          <Button
            type="button"
            variant={saved?.rating === 1 ? "default" : "outline"}
            className="h-11 gap-2 px-3 sm:h-9"
            aria-pressed={saved?.rating === 1}
            disabled={pending}
            onClick={() => void send(1, "")}
          >
            <ThumbsUp className="size-4" aria-hidden="true" />
            {t("Berguna")}</Button>
          <Button
            ref={badButton}
            type="button"
            variant={saved?.rating === -1 || choosing === -1 ? "default" : "outline"}
            className="h-11 gap-2 px-3 sm:h-9"
            aria-pressed={saved?.rating === -1}
            disabled={pending}
            onClick={() => setChoosing(-1)}
          >
            <ThumbsDown className="size-4" aria-hidden="true" />
            {t("Kurang")}</Button>
        </div>
        {pending && <Spinner />}
      </div>

      {choosing === -1 && (
        <form onSubmit={onNote} className="flex flex-col gap-2">
          <label htmlFor="feedback-note" className="text-sm text-muted-foreground">
            {t("Apa yang kurang? (boleh kosong)")}</label>
          <textarea
            id="feedback-note"
            name="note"
            defaultValue={saved?.rating === -1 ? (saved.note ?? "") : ""}
            rows={3}
            maxLength={500}
            autoFocus
            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-[15px]"
          />
          <div className="flex gap-2">
            <Button type="submit" className="h-11 gap-2 px-3 sm:h-9" disabled={pending}>
              {t("Kirim")}</Button>
            <Button type="button" variant="ghost" className="h-9 px-3" onClick={() => setChoosing(null)} disabled={pending}>
              {t("Batal")}</Button>
          </div>
        </form>
      )}

      {saved && choosing === null && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("Terima kasih, penilaianmu tersimpan")}{saved.note ? `: "${saved.note}"` : ""}.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
