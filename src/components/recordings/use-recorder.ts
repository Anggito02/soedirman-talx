import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { CaptureSession } from "@/lib/recordings/capture-session";
import { createRecording, finishRecording } from "@/lib/recordings/client";
import { useLeaveGuard } from "@/lib/recordings/leave-guard";
import { MAX_DURATION_MS } from "@/lib/recordings/limits";
import type { SessionFieldValues } from "./session-fields";
import { useChunkUploads } from "./use-chunk-uploads";
import { useLevelMeter } from "./use-level-meter";
import { useWakeLock } from "./use-wake-lock";
import { startNavigationProgress } from "@/components/nav/navigation-progress";

export type RecorderPhase = "setup" | "starting" | "recording" | "stopping" | "error";

/** Bagian yang mungkin kosong di rekaman: halaman ditinggalkan, atau mikrofon dibisukan sistem (bagian 25). */
export interface RecordingGap {
  kind: "hidden" | "muted";
  ms: number;
}

/** Jeda (layar terkunci, pindah aplikasi, mikrofon dibisukan) yang dianggap layak diberitahukan. */
const NOTABLE_GAP_MS = 3_000;

/**
 * Keadaan perekam langsung (docs/PLAN.md bagian 7, 19, dan 25): izin mikrofon, gangguan, jeda, dan penyimpanan akhir.
 * Pemotongan audio ada di `CaptureSession`, unggahan di `useChunkUploads`.
 * `onUnsent` dipanggil bila ada potongan yang belum terunggah, supaya tawaran unggah ulang diperbarui.
 */
export function useRecorder({
  setError,
  onUnsent,
}: {
  setError: (message: string | null) => void;
  onUnsent: () => Promise<void>;
}) {
  const t = useT();
  const router = useRouter();
  const uploads = useChunkUploads();
  const { start: startMeter, wake: wakeMeter, stop: stopMeter, levels } = useLevelMeter();
  const { request: requestWakeLock, release: releaseWakeLock } = useWakeLock();

  const [phase, setPhase] = useState<RecorderPhase>("setup");
  const [elapsed, setElapsed] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [gap, setGap] = useState<RecordingGap | null>(null);
  const [paused, setPaused] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<CaptureSession | null>(null);
  const recordingIdRef = useRef<string | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mutedSinceRef = useRef<number | null>(null);
  const hiddenSinceRef = useRef<number | null>(null);
  const stoppingRef = useRef(false);
  // Menandai komponen masih terpasang: start() menunggu izin mikrofon dan server, dan pengguna bisa
  // pindah halaman selama itu. Tanpa pemeriksaan ini mikrofon menyala tanpa ada yang mengendalikannya.
  const mountedRef = useRef(false);

  // Tanya dulu sebelum menutup, memuat ulang, atau pindah menu selama merekam dan menyimpan bagian terakhir.
  useLeaveGuard(phase === "starting" || phase === "recording" || phase === "stopping");

  const cleanup = useCallback(() => {
    sessionRef.current?.clearTimers();
    if (tickRef.current) clearInterval(tickRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    stopMeter();
    releaseWakeLock();
  }, [releaseWakeLock, stopMeter]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanup();
    };
  }, [cleanup]);

  // Layar yang dimatikan melepas wake lock; minta lagi saat tab kembali terlihat. Lama halaman tersembunyi dicatat,
  // karena di sebagian HP (terutama iPhone) mikrofon berhenti menerima suara selama itu.
  useEffect(() => {
    if (phase !== "recording") return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenSinceRef.current = performance.now();
        return;
      }
      void requestWakeLock();
      wakeMeter();
      const since = hiddenSinceRef.current;
      hiddenSinceRef.current = null;
      if (since === null || mutedSinceRef.current !== null || sessionRef.current?.paused) return;
      const ms = performance.now() - since;
      if (ms >= NOTABLE_GAP_MS) setGap({ kind: "hidden", ms });
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [phase, requestWakeLock, wakeMeter]);

  async function stop({ interrupted = false }: { interrupted?: boolean } = {}) {
    const session = sessionRef.current;
    const recordingId = recordingIdRef.current;
    // Batas durasi dan tombol bisa memanggil ini bersamaan; cukup satu kali.
    if (stoppingRef.current || !session || !recordingId) return;
    stoppingRef.current = true;
    setPhase("stopping");
    const durationMs = await session.stop();
    cleanup();
    const outcome = await uploads.settle();
    if (outcome !== "ok") {
      setError(
        outcome === "lost"
          ? t("Sebagian rekaman gagal di-upload dan tidak sempat tersimpan di perangkat ini, jadi bagian itu hilang. Periksa koneksi lalu rekam ulang.")
          : t("Sebagian rekaman belum ter-upload. Rekaman aman tersimpan di perangkat ini; upload ulang di bawah."),
      );
      await onUnsent();
      setPhase("error");
      return;
    }
    try {
      await finishRecording(recordingId, durationMs);
      startNavigationProgress();
      router.push(`/rekaman/${recordingId}${interrupted ? "?terhenti=1" : ""}`);
    } catch (cause) {
      setError(cause instanceof Error ? t(cause.message) : t("Rekaman tidak bisa diproses."));
      setPhase("error");
    }
  }

  /** Mikrofon diambil aplikasi lain, izinnya dicabut, atau perekam browser berhenti: simpan dan proses yang sudah ada. */
  function interrupt() {
    // Setelah halaman ditinggalkan, pembersihan mematikan mikrofon dan perekam ikut berhenti: itu bukan gangguan.
    // Potongan yang sudah ada tetap di perangkat untuk diunggah dari halaman Rekam.
    if (mountedRef.current) void stop({ interrupted: true });
  }
  // Pendengar mikrofon dan perekam dipasang sekali; isinya selalu yang terbaru.
  const interruptRef = useRef(interrupt);
  useEffect(() => {
    interruptRef.current = interrupt;
  });

  /** Memantau mikrofon: berakhir berarti perekaman terputus; dibisukan sistem berarti jeda tanpa suara. */
  function watchTrack(stream: MediaStream) {
    const [track] = stream.getAudioTracks();
    if (!track) return;
    track.addEventListener("ended", () => interruptRef.current());
    track.addEventListener("mute", () => {
      mutedSinceRef.current = performance.now();
      setMicMuted(true);
    });
    track.addEventListener("unmute", () => {
      const since = mutedSinceRef.current;
      mutedSinceRef.current = null;
      setMicMuted(false);
      if (since === null || sessionRef.current?.paused) return;
      const ms = performance.now() - since;
      if (ms >= NOTABLE_GAP_MS) setGap({ kind: "muted", ms });
    });
  }

  async function start(fields: SessionFieldValues) {
    if (!fields.title.trim()) {
      setError(t("Isi judul rekaman dulu."));
      return;
    }
    setError(null);
    setPhase("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      if (!mountedRef.current) return cleanup();
      const created = await createRecording({
        title: fields.title.trim(),
        sessionType: fields.sessionType,
        source: "recorded",
        languageHint: fields.language || null,
        recordedAt: new Date().toISOString(),
        layout: "stream",
        brainIds: fields.brainIds,
        mainBrain: fields.mainBrain,
      });
      if (!mountedRef.current) return cleanup();
      recordingIdRef.current = created.id;
      stoppingRef.current = false;
      mutedSinceRef.current = null;
      uploads.reset();
      setMicMuted(false);
      setGap(null);
      setElapsed(0);
      setPaused(false);
      watchTrack(stream);
      const session = new CaptureSession(stream, {
        recordingId: created.id,
        title: fields.title,
        onChunk: uploads.add,
        onInterrupt: () => interruptRef.current(),
      });
      sessionRef.current = session;
      session.start(created.layout);
      startMeter(stream, () => session.paused);
      void requestWakeLock();
      tickRef.current = setInterval(() => {
        const ms = session.elapsed();
        setElapsed(ms);
        if (ms >= MAX_DURATION_MS) void stop();
      }, 500);
      setPhase("recording");
    } catch (cause) {
      cleanup();
      if (!mountedRef.current) return;
      const denied = cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "SecurityError");
      setError(
        denied
          ? t("Izin mikrofon ditolak. Izinkan mikrofon untuk situs ini di pengaturan browser, lalu coba lagi.")
          : cause instanceof Error
            ? t(cause.message)
            : t("Perekaman tidak bisa dimulai."),
      );
      setPhase("error");
    }
  }

  function pause() {
    if (!sessionRef.current?.pause()) return;
    setPaused(true);
    setGap(null);
  }

  function resume() {
    if (!sessionRef.current?.resume()) return;
    // Bisu atau halaman tersembunyi selama jeda bukan bagian yang hilang dari rekaman.
    if (mutedSinceRef.current !== null) mutedSinceRef.current = performance.now();
    if (hiddenSinceRef.current !== null) hiddenSinceRef.current = performance.now();
    setPaused(false);
  }

  return {
    phase,
    elapsed,
    levels,
    saved: uploads.saved,
    waiting: uploads.waiting,
    paused,
    micMuted,
    gap,
    start,
    stop: () => void stop(),
    pause,
    resume,
  };
}
