"use client";

import { Pencil } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";


/** Teks satu bagian transkrip yang bisa dikoreksi. Teks baru tampil setelah server menyimpannya. */
export function SegmentText({
  recordingId,
  seq,
  text,
  isUncertain,
  editable = true,
}: {
  recordingId: string;
  seq: number;
  text: string;
  isUncertain: boolean;
  /** Hanya pemilik rekaman yang bisa mengoreksi; anggota Collective Brain hanya membaca. */
  editable?: boolean;
}) {
  const t = useT();
  const [shown, setShown] = useState(text);
  const [uncertain, setUncertain] = useState(isUncertain);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [learned, setLearned] = useState(0);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  // Form koreksi dibongkar saat selesai; kembalikan fokus ke tombol Koreksi supaya pengguna keyboard tidak kehilangan posisi.
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = String(new FormData(event.currentTarget).get("text") ?? "").trim();
    if (!next || next === shown) {
      setEditing(false);
      return;
    }
    setError(null);
    setPending(true);
    const response = await fetch(`/api/recordings/${recordingId}/segments/${seq}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: next }),
    }).catch(() => null);
    setPending(false);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(t(body?.error ?? "Koreksi tidak bisa disimpan. Coba lagi."));
      return;
    }
    const body = (await response.json().catch(() => ({}))) as { learned?: number };
    setShown(next);
    setUncertain(false);
    setLearned(body.learned ?? 0);
    setEditing(false);
  }

  if (editing) {
    return (
      <form onSubmit={save} className="flex min-w-0 flex-1 flex-col gap-2">
        <label className="sr-only" htmlFor={`segmen-${seq}`}>
          {t("Koreksi teks bagian ini")}</label>
        <textarea
          id={`segmen-${seq}`}
          name="text"
          defaultValue={shown}
          required
          rows={3}
          maxLength={4000}
          autoFocus
          className="w-full rounded-lg border border-input bg-card px-3 py-2 text-[15px] leading-relaxed"
        />
        <div className="flex items-center gap-2">
          <Button type="submit" className="h-9 gap-2 px-3" disabled={pending}>
            {pending && <Spinner />}
            {t("Simpan koreksi")}</Button>
          <Button type="button" variant="ghost" className="h-9 px-3" onClick={() => setEditing(false)} disabled={pending}>
            {t("Batal")}</Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    );
  }

  return (
    <span className="min-w-0 flex-1">
      <span
        className={uncertain ? "underline decoration-kunyit decoration-dotted decoration-2 underline-offset-4" : undefined}
        title={uncertain ? t("Bagian ini mungkin salah dengar") : undefined}
      >
        {shown}
      </span>{" "}
      {editable && (
      <button
        ref={editButton}
        type="button"
        onClick={() => setEditing(true)}
        className="tap inline-flex items-center gap-1 align-middle text-sm text-muted-foreground hover:text-nila-pekat focus-visible:text-nila-pekat"
        aria-label={t("Koreksi teks bagian ini")}
      >
        <Pencil className="size-3.5" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">{t("Koreksi")}</span>
      </button>
      )}
      {learned > 0 && (
        <span role="status" className="ml-2 text-sm text-muted-foreground">
          {t("{n} istilah masuk kamus.", { n: learned })}</span>
      )}
    </span>
  );
}
