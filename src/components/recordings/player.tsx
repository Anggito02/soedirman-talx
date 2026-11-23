"use client";

import { Pause, Play, X } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { formatTime } from "@/lib/pipeline/parts";
import { mergeRanges, type TimeRange } from "@/lib/recordings/speakers";

export type { TimeRange };
import { cn } from "@/lib/utils";import { useT } from "@/lib/i18n/client";


interface Chunk {
  seq: number;
  startMs: number;
  endMs: number | null;
}

interface PlayerApi {
  seek(ms: number): void;
  /** Memutar hanya rentang-rentang ini secara berurutan, melompati sisanya. */
  playOnly(ranges: TimeRange[], label: string): void;
  onlyLabel: string | null;
}

const PlayerContext = createContext<PlayerApi | null>(null);

export const usePlayer = () => useContext(PlayerContext);

/**
 * Pemutar rekaman. Rekaman satu aliran diputar sebagai satu berkas; rekaman berpotongan memilih potongan
 * yang memuat menit yang diminta, dan di akhir potongan lanjut ke potongan berikutnya pada posisi yang sama.
 */
export function PlayerProvider({
  recordingId,
  chunks: storedChunks,
  layout,
  durationMs,
  children,
}: {
  recordingId: string;
  chunks: Chunk[];
  layout: "standalone" | "stream";
  durationMs: number | null;
  children: ReactNode;
}) {
  const t = useT();
  const audioRef = useRef<HTMLAudioElement>(null);
  const currentRef = useRef<Chunk | null>(null);
  const pendingOffsetRef = useRef<number | null>(null);
  const onlyRef = useRef<TimeRange[] | null>(null);
  const [onlyLabel, setOnlyLabel] = useState<string | null>(null);
  const [positionMs, setPositionMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const whole = layout === "stream";
  const chunks = useMemo<Chunk[]>(
    () => (whole && storedChunks.length > 0 ? [{ seq: 0, startMs: 0, endMs: null }] : storedChunks),
    [whole, storedChunks],
  );
  const total = durationMs ?? Math.max(0, ...chunks.map((c) => c.endMs ?? c.startMs));
  const srcOf = useCallback(
    (chunk: Chunk) =>
      whole ? `/api/recordings/${recordingId}/audio` : `/api/recordings/${recordingId}/chunks/${chunk.seq}/audio`,
    [whole, recordingId],
  );

  const chunkFor = useCallback(
    (ms: number): Chunk | null => {
      let found: Chunk | null = null;
      for (const chunk of chunks) if (chunk.startMs <= ms) found = chunk;
      return found ?? chunks[0] ?? null;
    },
    [chunks],
  );

  const seekTo = useCallback((ms: number) => {
    const audio = audioRef.current;
    const chunk = chunkFor(ms);
    if (!audio || !chunk) return;
    const offset = Math.max(0, (ms - chunk.startMs) / 1000);
    setPositionMs(ms);
    if (currentRef.current?.seq !== chunk.seq) {
      currentRef.current = chunk;
      pendingOffsetRef.current = offset;
      setLoading(true);
      audio.src = srcOf(chunk);
      audio.load();
    } else {
      audio.currentTime = offset;
    }
    void audio.play().catch(() => setPlaying(false));
  }, [chunkFor, srcOf]);

  const clearOnly = useCallback(() => {
    onlyRef.current = null;
    setOnlyLabel(null);
  }, []);

  const seek = useCallback(
    (ms: number) => {
      clearOnly();
      seekTo(ms);
    },
    [clearOnly, seekTo],
  );

  const playOnly = useCallback(
    (ranges: TimeRange[], label: string) => {
      const merged = mergeRanges(ranges);
      if (merged.length === 0) return;
      onlyRef.current = merged;
      setOnlyLabel(label);
      seekTo(merged[0].startMs);
    },
    [seekTo],
  );

  // Nilai konteks tetap sama selama posisi putar berjalan, supaya cap waktu dan kartu pembicara tidak
  // digambar ulang setiap detik.
  const api = useMemo<PlayerApi>(() => ({ seek, playOnly, onlyLabel }), [seek, playOnly, onlyLabel]);

  /** Dalam mode satu pembicara: lompat ke ucapan berikutnya bila posisi sudah lewat ucapan saat ini. */
  const followOnly = (ms: number) => {
    const ranges = onlyRef.current;
    if (!ranges) return;
    if (ranges.some((r) => ms >= r.startMs - 300 && ms < r.endMs)) return;
    const next = ranges.find((r) => r.startMs > ms);
    if (next) seekTo(next.startMs);
    else {
      audioRef.current?.pause();
      clearOnly();
    }
  };

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!currentRef.current) return seek(0);
    if (audio.paused) void audio.play().catch(() => setPlaying(false));
    else audio.pause();
  };

  if (chunks.length === 0) return <PlayerContext.Provider value={null}>{children}</PlayerContext.Provider>;

  return (
    <PlayerContext.Provider value={api}>
      {children}
      <div className="sticky bottom-0 z-10 mt-10 border-t border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-5 py-3 sm:px-8">
          {onlyLabel && (
            <p className="flex items-center gap-2 text-sm text-nila-pekat" role="status">
              <span>
                {t("Memutar ucapan")}{" "}<span className="font-bold">{onlyLabel}</span> {t("saja")}</span>
              <button
                type="button"
                onClick={clearOnly}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
              >
                <X className="size-3.5" aria-hidden="true" />
                {t("Putar semua")}</button>
            </p>
          )}
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? t("Jeda") : t("Putar rekaman")}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-nila-latar text-white hover:bg-nila-pekat"
            >
              {playing ? <Pause className="size-5" aria-hidden="true" /> : <Play className="size-5 translate-x-px" aria-hidden="true" />}
            </button>
            <span className="w-24 shrink-0 text-sm font-semibold tabular-nums text-nila-pekat">
              {formatTime(positionMs)}
              <span className="font-normal text-muted-foreground"> / {formatTime(total)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, total)}
              step={1000}
              value={Math.min(positionMs, total)}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label={t("Posisi rekaman")}
              className="h-1.5 w-full cursor-pointer accent-[var(--nila)]"
            />
            {loading && <span className="sr-only" role="status">{t("Memuat audio")}</span>}
          </div>
        </div>
        <audio
          ref={audioRef}
          preload="none"
          onLoadedMetadata={(e) => {
            setLoading(false);
            if (pendingOffsetRef.current !== null) {
              e.currentTarget.currentTime = pendingOffsetRef.current;
              pendingOffsetRef.current = null;
            }
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => {
            const chunk = currentRef.current;
            if (!chunk || pendingOffsetRef.current !== null) return;
            const ms = chunk.startMs + e.currentTarget.currentTime * 1000;
            setPositionMs(ms);
            followOnly(ms);
          }}
          onEnded={() => {
            const chunk = currentRef.current;
            const next = chunk ? chunks.find((c) => c.seq > chunk.seq) : undefined;
            if (next) seekTo(Math.max(next.startMs, positionMs));
            else {
              setPlaying(false);
              clearOnly();
            }
          }}
          onError={() => setLoading(false)}
        />
      </div>
    </PlayerContext.Provider>
  );
}

/** Cap waktu yang bisa diklik untuk mendengar bagian aslinya. */
export function TimeButton({ ms, className }: { ms: number; className?: string }) {
  const t = useT();
  const player = useContext(PlayerContext);
  const label = formatTime(ms);
  if (!player) {
    return <span className={cn("rounded-md bg-accent px-1.5 py-0.5 text-xs font-bold tabular-nums text-accent-foreground", className)}>{label}</span>;
  }
  return (
    <button
      type="button"
      onClick={() => player.seek(ms)}
      aria-label={t("Dengar dari menit {v0}", { v0: label })}
      className={cn(
        "rounded-md bg-accent px-1.5 py-0.5 text-xs font-bold tabular-nums text-accent-foreground hover:bg-kunyit hover:text-kunyit-foreground",
        className,
      )}
    >
      {label}
    </button>
  );
}
