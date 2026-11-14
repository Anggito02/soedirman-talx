"use client";

import { Pause, Play } from "lucide-react";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { formatTime } from "@/lib/pipeline/parts";
import { cn } from "@/lib/utils";

interface Chunk {
  seq: number;
  startMs: number;
  endMs: number | null;
}

interface PlayerApi {
  seek(ms: number): void;
}

const PlayerContext = createContext<PlayerApi | null>(null);

/**
 * Pemutar rekaman yang terdiri dari beberapa potongan. Lompat ke menit mana pun memilih potongan yang
 * memuat menit itu; di akhir potongan, pemutaran lanjut ke potongan berikutnya pada posisi yang sama.
 */
export function PlayerProvider({
  recordingId,
  chunks,
  durationMs,
  children,
}: {
  recordingId: string;
  chunks: Chunk[];
  durationMs: number | null;
  children: ReactNode;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const currentRef = useRef<Chunk | null>(null);
  const pendingOffsetRef = useRef<number | null>(null);
  const [positionMs, setPositionMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const total = durationMs ?? Math.max(0, ...chunks.map((c) => c.endMs ?? c.startMs));

  const chunkFor = (ms: number): Chunk | null => {
    let found: Chunk | null = null;
    for (const chunk of chunks) if (chunk.startMs <= ms) found = chunk;
    return found ?? chunks[0] ?? null;
  };

  const seek = (ms: number) => {
    const audio = audioRef.current;
    const chunk = chunkFor(ms);
    if (!audio || !chunk) return;
    const offset = Math.max(0, (ms - chunk.startMs) / 1000);
    setPositionMs(ms);
    if (currentRef.current?.seq !== chunk.seq) {
      currentRef.current = chunk;
      pendingOffsetRef.current = offset;
      setLoading(true);
      audio.src = `/api/recordings/${recordingId}/chunks/${chunk.seq}/audio`;
      audio.load();
    } else {
      audio.currentTime = offset;
    }
    void audio.play().catch(() => setPlaying(false));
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
    <PlayerContext.Provider value={{ seek }}>
      {children}
      <div className="sticky bottom-0 z-10 mt-10 border-t border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-5 py-3 sm:px-8">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? "Jeda" : "Putar rekaman"}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-nila text-white hover:bg-nila-pekat"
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
            aria-label="Posisi rekaman"
            className="h-1.5 w-full cursor-pointer accent-[var(--nila)]"
          />
          {loading && <span className="sr-only" role="status">Memuat audio</span>}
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
            if (chunk) setPositionMs(chunk.startMs + e.currentTarget.currentTime * 1000);
          }}
          onEnded={() => {
            const chunk = currentRef.current;
            const next = chunk ? chunks.find((c) => c.seq > chunk.seq) : undefined;
            if (next) seek(Math.max(next.startMs, positionMs));
            else setPlaying(false);
          }}
          onError={() => setLoading(false)}
        />
      </div>
    </PlayerContext.Provider>
  );
}

/** Cap waktu yang bisa diklik untuk mendengar bagian aslinya. */
export function TimeButton({ ms, className }: { ms: number; className?: string }) {
  const player = useContext(PlayerContext);
  const label = formatTime(ms);
  if (!player) {
    return <span className={cn("rounded-md bg-accent px-1.5 py-0.5 text-xs font-bold tabular-nums text-accent-foreground", className)}>{label}</span>;
  }
  return (
    <button
      type="button"
      onClick={() => player.seek(ms)}
      aria-label={`Dengar dari menit ${label}`}
      className={cn(
        "rounded-md bg-accent px-1.5 py-0.5 text-xs font-bold tabular-nums text-accent-foreground hover:bg-kunyit hover:text-nila-pekat",
        className,
      )}
    >
      {label}
    </button>
  );
}
