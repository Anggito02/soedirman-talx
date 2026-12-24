"use client";

import { Download, Headphones, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatTime } from "@/lib/pipeline/parts";
import type { RecapInfo } from "@/lib/recordings/queries";
import { useT } from "@/lib/i18n/client";
import { INTL_LOCALE } from "@/lib/i18n/locales";


const SPEEDS = [0.75, 1, 1.25, 1.5] as const;
const POLL_MS = 4_000;

/** Rekap suara 2 sampai 3 menit dari summary, dibuat saat tombol ditekan (docs/PLAN.md bagian 20). */
export function RecapPanel({ recordingId, recap }: { recordingId: string; recap: RecapInfo | null }) {
  const t = useT();
  const router = useRouter();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [requested, setRequested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<number>(1);
  const processing = requested || recap?.status === "processing";

  // Pantau sampai rekap selesai atau gagal, lalu muat ulang data halaman.
  useEffect(() => {
    if (!processing) return;
    let stopped = false;
    const timer = setInterval(async () => {
      const response = await fetch(`/api/recordings/${recordingId}/recap`, { cache: "no-store" }).catch(() => null);
      if (stopped || !response?.ok) return;
      const body = (await response.json()) as { status: string };
      if (body.status !== "processing") {
        stopped = true;
        clearInterval(timer);
        setRequested(false);
        router.refresh();
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [processing, recordingId, router]);

  async function create() {
    setError(null);
    setRequested(true);
    const response = await fetch(`/api/recordings/${recordingId}/recap`, { method: "POST" }).catch(() => null);
    if (!response || (!response.ok && response.status !== 409)) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(t(body?.error ?? "Rekap suara tidak bisa dimulai. Coba lagi."));
      setRequested(false);
    }
  }

  const done = recap?.status === "done" && !processing;
  // Versi audio di alamat supaya pemutar tidak memakai rekap lama setelah dibuat ulang.
  const src = done ? `/api/recordings/${recordingId}/recap/audio?v=${encodeURIComponent(recap.updatedAt)}` : null;

  return (
    <section
      aria-labelledby="rekap-suara"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:flex-row sm:items-center sm:gap-6 sm:px-6"
    >
      <div className="flex items-center gap-4 sm:w-64 sm:shrink-0">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-kunyit text-kunyit-foreground">
          <Headphones className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 id="rekap-suara" className="font-bold text-nila-pekat">
            {t("Rekap suara")}</h2>
          <p className="text-sm text-muted-foreground">
            {done && recap.durationMs ? t("{v0}, dibacakan dari ringkasan.", { v0: formatTime(recap.durationMs) }) : t("Ringkasan ini dibacakan dalam 2 sampai 3 menit.")}
          </p>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {processing && (
          <p className="flex items-center gap-2 text-sm text-nila-pekat" role="status">
            <Spinner />
            {t("Sedang membuat rekap suara. Biasanya selesai dalam satu sampai dua menit.")}</p>
        )}

        {!processing && !recap && (
          <Button className="h-10 w-fit gap-2 px-4" onClick={create}>
            <Headphones className="size-4" aria-hidden="true" />
            {t("Buat rekap suara")}</Button>
        )}

        {!processing && recap?.status === "failed" && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-destructive">{recap.error ?? t("Rekap suara gagal dibuat.")}</p>
            <Button variant="outline" className="h-9 gap-2 bg-card px-3" onClick={create}>
              <RotateCcw className="size-4" aria-hidden="true" />
              {t("Coba lagi")}</Button>
          </div>
        )}

        {src && (
          <>
            <audio
              ref={audioRef}
              src={src}
              controls
              preload="metadata"
              className="w-full"
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = speed;
              }}
            >
              {t("Browser ini tidak bisa memutar audio.")}</audio>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <div role="group" aria-label={t("Kecepatan putar")} className="flex items-center gap-1">
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={speed === s}
                    onClick={() => {
                      setSpeed(s);
                      if (audioRef.current) audioRef.current.playbackRate = s;
                    }}
                    className={
                      speed === s
                        ? "tap rounded-md bg-nila-latar px-2 py-0.5 font-semibold text-white"
                        : "tap rounded-md px-2 py-0.5 font-semibold text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
                    }
                  >
                    {s.toLocaleString(INTL_LOCALE[t.locale])}×</button>
                ))}
              </div>
              <a
                href={`${src}&unduh`}
                download
                className="tap inline-flex items-center gap-1.5 font-semibold text-nila hover:text-nila-pekat"
              >
                <Download className="size-4" aria-hidden="true" />
                {t("Unduh")}</a>
              <button
                type="button"
                onClick={create}
                className="tap inline-flex items-center gap-1.5 font-semibold text-muted-foreground hover:text-nila-pekat"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                {t("Buat ulang")}</button>
            </div>
            {recap?.outdated && (
              <p className="text-sm text-accent-foreground">{t("Ringkasan sudah berubah sejak rekap ini dibuat. Buat ulang supaya sesuai.")}</p>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
