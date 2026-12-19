"use client";

import { Pause, Play } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import type { Translate } from "@/lib/i18n/locales";
import { formatTime } from "@/lib/pipeline/parts";
import { formatDuration } from "@/lib/recordings/format";
import type { PendingChunk } from "@/lib/recordings/pending-store";
import { SessionFields, type BrainChoice, type SessionFieldValues } from "./session-fields";
import { useLeftovers } from "./use-leftovers";
import { useRecorder, type RecordingGap } from "./use-recorder";

const noSubscribe = () => () => {};
const canRecord = () => typeof window.MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

function gapText(gap: RecordingGap, t: Translate): string {
  const durasi = formatDuration(gap.ms, t);
  return gap.kind === "hidden"
    ? t("Halaman ini sempat ditinggalkan sekitar {durasi}. Di sebagian HP, terutama iPhone, mikrofon berhenti saat layar terkunci atau pindah aplikasi, jadi bagian itu mungkin kosong.", { durasi })
    : t("Mikrofon sempat tidak menerima suara sekitar {durasi}; bagian itu kosong di rekaman.", { durasi });
}

function LeftoversNotice({ chunks, recovering, onRecover }: { chunks: PendingChunk[]; recovering: boolean; onRecover: () => void }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-kunyit/50 bg-accent px-5 py-4 text-accent-foreground sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm">
        {t("Ada {n} potongan rekaman “{judul}” yang belum ter-upload di perangkat ini.", {
          n: chunks.length,
          judul: chunks[0].title || t("tanpa judul"),
        })}
      </p>
      <Button className="h-10 shrink-0 gap-2 px-4" onClick={onRecover} disabled={recovering}>
        {recovering && <Spinner />}
        {recovering ? t("Mengupload…") : t("Upload dan proses")}
      </Button>
    </div>
  );
}

/** Perekam langsung (docs/PLAN.md bagian 7). Keadaannya di `useRecorder`, pemotongan audionya di `CaptureSession`. */
export function Recorder({ brains = [] }: { brains?: BrainChoice[] }) {
  const t = useT();
  const [fields, setFields] = useState<SessionFieldValues>({
    title: "",
    sessionType: "meeting",
    language: "",
    brainIds: [],
    mainBrain: true,
  });
  // Di server dianggap bisa, supaya tampilan pertama sama; browser lalu memeriksa sungguhan.
  const supported = useSyncExternalStore(noSubscribe, canRecord, () => true);
  const [error, setError] = useState<string | null>(null);
  const { leftovers, recovering, refresh, recover } = useLeftovers(setError);
  const { phase, elapsed, levels, saved, waiting, paused, micMuted, gap, start, stop, pause, resume } = useRecorder({
    setError,
    onUnsent: refresh,
  });

  if (!supported) {
    return (
      <p className="rounded-xl border border-border bg-card px-5 py-4 text-muted-foreground">
        {t("Browser ini tidak bisa merekam. Rekam dengan aplikasi perekam bawaan HP, lalu")}{" "}
        <a href="/unggah" className="font-bold text-nila underline decoration-kunyit decoration-2 underline-offset-4">
          {t("upload filenya")}</a>
        .
      </p>
    );
  }

  const recording = phase === "recording";
  const gapNote = gap && gapText(gap, t);
  return (
    <div className="flex flex-col gap-6">
      {leftovers.length > 0 && phase !== "recording" && (
        <LeftoversNotice chunks={leftovers} recovering={recovering} onRecover={() => void recover()} />
      )}

      <SessionFields values={fields} onChange={setFields} disabled={phase !== "setup" && phase !== "error"} brains={brains} />

      <section
        aria-label={t("Perekam")}
        className="flex flex-col items-center gap-6 rounded-2xl border border-border bg-card px-5 py-8 sm:px-8"
      >
        <div className="flex h-20 w-full max-w-xl items-center gap-[3px]" aria-hidden="true">
          {levels.map((level, i) => (
            <span
              key={i}
              style={{ height: `${Math.round(level * 100)}%` }}
              className={recording && !paused ? "w-full rounded-full bg-nila-latar transition-[height] duration-100" : "w-full rounded-full bg-input"}
            />
          ))}
        </div>
        <p
          className={`text-4xl font-extrabold tabular-nums tracking-tight ${recording && paused ? "text-muted-foreground" : "text-nila-pekat"}`}
          aria-live="off"
        >
          {formatTime(elapsed)}
        </p>
        <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
          {phase === "setup" && t("Siap merekam. Biarkan layar tetap menyala selama merekam.")}
          {phase === "starting" && t("Meminta izin mikrofon…")}
          {recording && paused && t("Dijeda. Suara tidak direkam sampai kamu menekan Lanjutkan.")}
          {recording &&
            !paused &&
            (waiting > 0
              ? t("Merekam. {n} bagian tersimpan di server, {m} sedang di-upload.", { n: saved, m: waiting })
              : t("Merekam. {n} bagian tersimpan di server.", { n: saved }))}
          {phase === "stopping" && t("Menyimpan bagian terakhir…")}
          {phase === "error" && t("Perekaman berhenti.")}
        </p>
        {recording && !paused && micMuted && (
          <p role="alert" className="w-full max-w-xl rounded-lg border border-kunyit/50 bg-accent px-4 py-3 text-sm text-accent-foreground">
            {t("Mikrofon sedang tidak menerima suara. Biasanya karena layar terkunci, ada panggilan masuk, atau aplikasi lain memakai mikrofon. Rekaman berlanjut begitu suara kembali.")}
          </p>
        )}
        {/* Wadah pengumuman selalu ada supaya pembaca layar mengumumkan catatan jeda saat isinya muncul. */}
        <p
          role="status"
          className={
            recording && !micMuted && gapNote
              ? "w-full max-w-xl rounded-lg border border-border bg-background px-4 py-3 text-sm text-muted-foreground"
              : "sr-only"
          }
        >
          {recording && !micMuted ? gapNote : null}
        </p>
        {recording ? (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button variant="outline" className="h-12 gap-2 px-6 text-base" onClick={paused ? resume : pause}>
              {paused ? <Play aria-hidden="true" className="size-4" /> : <Pause aria-hidden="true" className="size-4" />}
              {paused ? t("Lanjutkan") : t("Jeda")}
            </Button>
            <Button className="h-12 gap-2 bg-destructive-latar px-8 text-base text-white hover:bg-destructive-latar/90" onClick={stop}>
              <span aria-hidden="true" className="size-3 rounded-sm bg-white" />
              {t("Selesai merekam")}</Button>
          </div>
        ) : (
          <Button
            className="h-12 gap-2 px-8 text-base"
            onClick={() => void start(fields)}
            disabled={phase === "starting" || phase === "stopping"}
          >
            {phase === "starting" || phase === "stopping" ? (
              <Spinner className="size-5" />
            ) : (
              <span aria-hidden="true" className="size-3 rounded-full bg-kunyit" />
            )}
            {phase === "stopping" ? t("Menyimpan…") : t("Mulai merekam")}
          </Button>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
