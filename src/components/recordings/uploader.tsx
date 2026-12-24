"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { readDuration, splitToWavChunks, splitToWavStream } from "@/lib/audio/split";
import { formatTime } from "@/lib/pipeline/parts";
import { createRecording, finishRecording, uploadChunk, type RecordingLayout } from "@/lib/recordings/client";
import {
  ACCEPT_ATTR,
  BROWSER_SPLIT_MAX_DURATION_MS,
  DIRECT_UPLOAD_MAX_BYTES,
  formatBytes,
  MAX_DURATION_MS,
  MAX_FILE_BYTES,
  MAX_FILES,
} from "@/lib/recordings/limits";
import { cn } from "@/lib/utils";
import { SessionFields, type BrainChoice, type SessionFieldValues } from "./session-fields";
import { useT } from "@/lib/i18n/client";
import { startNavigationProgress } from "@/components/nav/navigation-progress";


interface Item {
  key: string;
  file: File;
  durationMs: number | null;
  /** Masalah yang membuat file ini tidak bisa diunggah. */
  problem: string | null;
  state: "ready" | "working" | "done" | "failed";
  label: string;
  progress: number;
  recordingId?: string;
}

const titleFromName = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 200);

function problemFor(file: File, durationMs: number | null): string | null {
  if (file.size > MAX_FILE_BYTES) return `Lebih dari ${formatBytes(MAX_FILE_BYTES)}.`;
  if (durationMs !== null && durationMs > MAX_DURATION_MS) return "Lebih dari 4 jam.";
  if (file.size > DIRECT_UPLOAD_MAX_BYTES && durationMs !== null && durationMs > BROWSER_SPLIT_MAX_DURATION_MS) {
    return "File sebesar ini baru bisa di-upload sampai 2 jam. Potong dulu menjadi beberapa file.";
  }
  return null;
}

/**
 * Unggah rekaman yang sudah ada (docs/PLAN.md bagian 7a). File sampai 25 MB dikirim utuh; file yang
 * lebih besar dipotong per 5 menit di browser sebelum dikirim. Beberapa file bisa menjadi rekaman
 * terpisah atau digabung berurutan menjadi satu rekaman.
 */
export function Uploader({ brains = [] }: { brains?: BrainChoice[] }) {
  const t = useT();
  const router = useRouter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [fields, setFields] = useState<SessionFieldValues>({
    title: "",
    sessionType: "meeting",
    language: "",
    brainIds: [],
    mainBrain: true,
  });
  const [mode, setMode] = useState<"separate" | "join">("separate");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const update = (key: string, patch: Partial<Item>) =>
    setItems((list) => list.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  async function addFiles(files: FileList | File[]) {
    setError(null);
    const incoming = [...files].slice(0, MAX_FILES - items.length);
    if (files.length > incoming.length) setError(t("Paling banyak {v0} file sekaligus.", { v0: MAX_FILES }));
    const added: Item[] = incoming.map((file) => ({
      key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
      file,
      durationMs: null,
      problem: file.size > MAX_FILE_BYTES ? t("Lebih dari {v0}.", { v0: formatBytes(MAX_FILE_BYTES) }) : null,
      state: "ready",
      label: t("Membaca durasi…"),
      progress: 0,
    }));
    setItems((list) => [...list, ...added]);
    if (!fields.title && added[0]) setFields((f) => ({ ...f, title: titleFromName(added[0].file.name) }));
    for (const item of added) {
      const durationMs = await readDuration(item.file);
      update(item.key, { durationMs, problem: problemFor(item.file, durationMs), label: "" });
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!busy && event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
  }

  /** Mengunggah satu file sebagai potongan-potongan mulai dari `seq`, pada posisi `offsetMs`. */
  async function sendFile(
    item: Item,
    recordingId: string,
    seq: number,
    offsetMs: number,
    layout: RecordingLayout = "standalone",
  ): Promise<number> {
    if (item.file.size <= DIRECT_UPLOAD_MAX_BYTES) {
      update(item.key, { label: t("Mengupload"), progress: 0 });
      await uploadChunk(
        recordingId,
        seq,
        item.file,
        { startMs: offsetMs, endMs: item.durationMs !== null ? offsetMs + item.durationMs : null },
        (fraction) => update(item.key, { progress: fraction }),
      );
      return seq + 1;
    }
    const split = layout === "stream" ? splitToWavStream : splitToWavChunks;
    const chunks = await split(item.file, (label) => update(item.key, { label }));
    for (const [i, chunk] of chunks.entries()) {
      update(item.key, { label: t("Mengupload bagian {v0} dari {v1}", { v0: i + 1, v1: chunks.length }), progress: i / chunks.length });
      await uploadChunk(
        recordingId,
        seq + i,
        chunk.blob,
        { startMs: offsetMs + chunk.startMs, endMs: offsetMs + chunk.endMs },
        (fraction) => update(item.key, { progress: (i + fraction) / chunks.length }),
      );
    }
    return seq + chunks.length;
  }

  async function submit() {
    setError(null);
    const usable = items.filter((item) => !item.problem && item.state !== "done");
    if (usable.length === 0) return setError(t("Pilih minimal satu file yang bisa di-upload."));
    if (mode === "join" && usable.length === 1 && !fields.title.trim()) return setError(t("Isi judul rekaman dulu."));
    if (mode === "join" && usable.length > 1) {
      if (usable.some((item) => item.file.size > DIRECT_UPLOAD_MAX_BYTES)) {
        return setError(t("Gabung hanya untuk file sampai {v0}. Upload file besar secara terpisah.", { v0: formatBytes(DIRECT_UPLOAD_MAX_BYTES) }));
      }
      if (usable.some((item) => item.durationMs === null)) {
        return setError(t("Durasi salah satu file tidak terbaca, jadi tidak bisa digabung. Upload secara terpisah."));
      }
      const total = usable.reduce((sum, item) => sum + (item.durationMs ?? 0), 0);
      if (total > MAX_DURATION_MS) return setError(t("Gabungan file lebih dari 4 jam."));
    }

    setBusy(true);
    const created: string[] = [];
    try {
      if (mode === "join" && usable.length > 1) {
        const { id: recordingId } = await createRecording({
          title: fields.title.trim() || titleFromName(usable[0].file.name),
          sessionType: fields.sessionType,
          source: "uploaded",
          languageHint: fields.language || null,
          originalFilename: usable.map((u) => u.file.name).join(", ").slice(0, 255),
          recordedAt: new Date(usable[0].file.lastModified).toISOString(),
          brainIds: fields.brainIds,
          mainBrain: fields.mainBrain,
        });
        let seq = 0;
        let offset = 0;
        for (const item of usable) {
          update(item.key, { state: "working", recordingId });
          seq = await sendFile(item, recordingId, seq, offset);
          offset += item.durationMs ?? 0;
          update(item.key, { state: "done", label: "Ter-upload", progress: 1 });
        }
        await finishRecording(recordingId, offset);
        created.push(recordingId);
      } else {
        for (const item of usable) {
          update(item.key, { state: "working", label: t("Menyiapkan"), progress: 0 });
          try {
            const { id: recordingId, layout } = await createRecording({
              title: usable.length === 1 && fields.title.trim() ? fields.title.trim() : titleFromName(item.file.name),
              sessionType: fields.sessionType,
              source: "uploaded",
              languageHint: fields.language || null,
              originalFilename: item.file.name.slice(0, 255),
              recordedAt: new Date(item.file.lastModified).toISOString(),
              // File besar dipotong di browser; satu aliran menjaga label pembicara tetap konsisten.
              layout: item.file.size > DIRECT_UPLOAD_MAX_BYTES ? "stream" : "standalone",
              brainIds: fields.brainIds,
              mainBrain: fields.mainBrain,
            });
            update(item.key, { recordingId });
            await sendFile(item, recordingId, 0, 0, layout);
            await finishRecording(recordingId, item.durationMs);
            update(item.key, { state: "done", label: t("Ter-upload, sedang diproses"), progress: 1 });
            created.push(recordingId);
          } catch (cause) {
            update(item.key, {
              state: "failed",
              label: cause instanceof Error ? cause.message : t("Gagal di-upload."),
            });
          }
        }
      }
      if (created.length === 1 && usable.length === 1) {
        startNavigationProgress();
        router.push(`/rekaman/${created[0]}`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Upload gagal. Coba lagi."));
      setItems((list) => list.map((item) => (item.state === "working" ? { ...item, state: "failed" } : item)));
    } finally {
      setBusy(false);
    }
  }

  const ready = items.filter((item) => !item.problem && item.state !== "done");
  return (
    <div className="flex flex-col gap-6">
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-input bg-card px-6 py-10 text-center transition-colors hover:border-nila",
          dragging && "border-nila bg-secondary",
          busy && "pointer-events-none opacity-60",
        )}
      >
        <span className="text-lg font-bold text-nila-pekat">{t("Pilih file rekaman")}</span>
        <span className="text-sm text-muted-foreground">
          {t("atau seret ke sini. MP3, M4A, WAV, OGG, WebM, FLAC, AMR, MP4, atau MOV.")}<br />
          {t("Sampai {n} file, masing-masing paling besar {ukuran} dan 4 jam.", { n: MAX_FILES, ukuran: formatBytes(MAX_FILE_BYTES) })}</span>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={ACCEPT_ATTR}
          multiple
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            if (e.target.files?.length) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </label>

      {items.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {items.map((item) => (
            <li key={item.key} className="flex flex-col gap-2 px-5 py-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-nila-pekat">{item.file.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatBytes(item.file.size)}
                    {item.durationMs !== null && `, ${formatTime(item.durationMs)}`}
                  </p>
                </div>
                {item.state === "ready" && !busy && (
                  <button
                    type="button"
                    onClick={() => setItems((list) => list.filter((x) => x.key !== item.key))}
                    className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
                  >
                    {t("Hapus")}</button>
                )}
                {item.state === "done" && item.recordingId && (
                  <Link href={`/rekaman/${item.recordingId}`} className="shrink-0 text-sm font-bold text-nila underline decoration-kunyit decoration-2 underline-offset-4">
                    {t("Lihat")}</Link>
                )}
              </div>
              {item.problem && <p className="text-sm font-medium text-destructive">{item.problem}</p>}
              {(item.state === "working" || item.state === "failed" || (item.state === "done" && item.label)) && (
                <div className="flex items-center gap-3">
                  {item.state === "working" && <Spinner className="text-nila" />}
                  <p className={cn("text-sm", item.state === "failed" ? "font-medium text-destructive" : "text-muted-foreground")}>
                    {item.label}
                  </p>
                </div>
              )}
              {item.state === "working" && (
                <div className="h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(item.progress * 100)}>
                  <div className="h-full rounded-full bg-nila-latar transition-[width]" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {items.length > 1 && (
        <fieldset className="flex flex-col gap-3" disabled={busy}>
          <legend className="mb-2 text-sm font-medium">{t("Beberapa file ini")}</legend>
          <label className="flex items-start gap-3 text-sm">
            <input type="radio" name="mode" checked={mode === "separate"} onChange={() => setMode("separate")} className="mt-1 accent-[var(--nila)]" />
            <span>
              <span className="font-semibold text-nila-pekat">{t("Jadi rekaman terpisah.")}</span> {t("Tiap file diproses sendiri dengan judul dari nama filenya.")}</span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="radio" name="mode" checked={mode === "join"} onChange={() => setMode("join")} className="mt-1 accent-[var(--nila)]" />
            <span>
              <span className="font-semibold text-nila-pekat">{t("Digabung berurutan jadi satu rekaman.")}</span> {t("Untuk alat perekam yang memecah satu sesi menjadi beberapa file.")}</span>
          </label>
        </fieldset>
      )}

      <SessionFields
        values={fields}
        onChange={setFields}
        disabled={busy}
        showTitle={items.length <= 1 || mode === "join"}
        brains={brains}
      />

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button className="h-12 gap-2 px-6 text-base" onClick={submit} disabled={busy || ready.length === 0}>
          {busy && <Spinner className="size-5" />}
          {busy ? t("Mengupload…") : ready.length > 1 && mode === "separate" ? t("Upload {v0} rekaman", { v0: ready.length }) : t("Upload dan proses")}
        </Button>
        {busy && <p className="text-sm text-muted-foreground">{t("Jangan tutup halaman ini sampai upload selesai.")}</p>}
      </div>
    </div>
  );
}
