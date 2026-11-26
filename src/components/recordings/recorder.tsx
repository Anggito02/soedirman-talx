"use client";

import { Pause, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { CHUNK_OVERLAP_MS, formatTime } from "@/lib/pipeline/parts";
import { createRecording, finishRecording, uploadChunk } from "@/lib/recordings/client";
import { formatDuration } from "@/lib/recordings/format";
import { CHUNK_MS, MAX_DURATION_MS } from "@/lib/recordings/limits";
import { useLeaveGuard } from "@/lib/recordings/leave-guard";
import { listPending, removePending, savePending, type PendingChunk } from "@/lib/recordings/pending-store";
import { SessionFields, type BrainChoice, type SessionFieldValues } from "./session-fields";
import { useT } from "@/lib/i18n/client";


type Phase = "setup" | "starting" | "recording" | "stopping" | "error";

const BARS = 48;

/** Format rekaman yang didukung browser ini, dengan urutan prioritas. */
function pickMimeType(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

const noSubscribe = () => () => {};
const canRecord = () => typeof window.MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

interface WakeLockLike {
  release(): Promise<void>;
}

/** Jeda (layar terkunci, pindah aplikasi, mikrofon dibisukan) yang dianggap layak diberitahukan. */
const NOTABLE_GAP_MS = 3_000;

/**
 * Perekam langsung (docs/PLAN.md bagian 7 dan 19). Ada dua cara memotong:
 * - Satu aliran (bila transkripsinya memisahkan pembicara): satu perekam berjalan terus dan menyerahkan
 *   irisan tiap 5 menit. Irisan yang disambung berurutan adalah satu file utuh, jadi label pembicara
 *   konsisten di seluruh rekaman.
 * - Berdiri sendiri (bahasa Jawa dan Sunda, Whisper): setiap 5 menit perekam baru dimulai 2 detik sebelum
 *   yang lama berhenti, sehingga tiap potongan adalah file utuh dan tidak ada kata yang hilang di sambungan.
 * Potongan disimpan ke IndexedDB, diunggah segera, dan baru dihapus dari penyangga setelah diterima server.
 *
 * Jeda (docs/PLAN.md bagian 26): semua perekam aktif di-`pause()`, dan semua waktu (jam, batas durasi, posisi
 * potongan, durasi akhir) dihitung dari `clock()`, yaitu waktu yang benar-benar terekam tanpa masa jeda.
 */
export function Recorder({ brains = [] }: { brains?: BrainChoice[] }) {
  const t = useT();
  const router = useRouter();
  const [fields, setFields] = useState<SessionFieldValues>({
    title: "",
    sessionType: "meeting",
    language: "",
    brainIds: [],
    mainBrain: true,
  });
  const [phase, setPhase] = useState<Phase>("setup");
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0.04));
  const [saved, setSaved] = useState(0);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Di server dianggap bisa, supaya tampilan pertama sama; browser lalu memeriksa sungguhan.
  const supported = useSyncExternalStore(noSubscribe, canRecord, () => true);
  const [leftovers, setLeftovers] = useState<PendingChunk[]>([]);
  const [recovering, setRecovering] = useState(false);
  // Gangguan selama merekam (docs/PLAN.md bagian 25): mikrofon dibisukan sistem, dan catatan jeda sesudahnya.
  const [micMuted, setMicMuted] = useState(false);
  const [gapNote, setGapNote] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const recordingIdRef = useRef<string | null>(null);
  const startRef = useRef(0);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  // `reschedule`: menjadwalkan ulang pergantian potongan berdiri sendiri setelah jeda.
  const activeRef = useRef(new Map<number, { recorder: MediaRecorder; stopped: Promise<void>; reschedule?: () => void }>());
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const failedRef = useRef(false);
  const wakeLockRef = useRef<WakeLockLike | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const frameRef = useRef<number | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mutedSinceRef = useRef<number | null>(null);
  const hiddenSinceRef = useRef<number | null>(null);
  // Perekaman dihentikan oleh browser atau sistem, bukan oleh pengguna.
  const interruptedRef = useRef(false);
  const interruptRef = useRef<() => void>(() => {});
  // Jeda: kapan jeda yang sedang berjalan dimulai, dan total jeda sebelumnya.
  const pausedAtRef = useRef<number | null>(null);
  const pausedTotalRef = useRef(0);
  /** Waktu terekam sejak mulai, tanpa masa jeda. */
  const clock = useCallback(
    () => (pausedAtRef.current ?? performance.now()) - startRef.current - pausedTotalRef.current,
    [],
  );

  useEffect(() => {
    void listPending().then(setLeftovers);
  }, []);

  // Tanya dulu sebelum menutup, memuat ulang, atau pindah menu selama merekam dan menyimpan bagian terakhir.
  useLeaveGuard(phase === "starting" || phase === "recording" || phase === "stopping");

  const requestWakeLock = useCallback(async () => {
    const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockLike> } };
    try {
      const lock = (await nav.wakeLock?.request("screen")) ?? null;
      // Halaman bisa sudah ditinggalkan selama permintaan berjalan; jangan biarkan layar terus menyala.
      if (lock && !mountedRef.current) {
        void lock.release().catch(() => {});
        return;
      }
      wakeLockRef.current = lock;
    } catch {
      wakeLockRef.current = null;
    }
  }, []);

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
      // Meteran suara berhenti di latar belakang di iOS; lanjutkan.
      void audioContextRef.current?.resume().catch(() => {});
      const since = hiddenSinceRef.current;
      hiddenSinceRef.current = null;
      if (
        since !== null &&
        performance.now() - since >= NOTABLE_GAP_MS &&
        mutedSinceRef.current === null &&
        pausedAtRef.current === null
      ) {
        setGapNote(
          t("Halaman ini sempat ditinggalkan sekitar {durasi}. Di sebagian HP, terutama iPhone, mikrofon berhenti saat layar terkunci atau pindah aplikasi, jadi bagian itu mungkin kosong.", {
            durasi: formatDuration(performance.now() - since, t),
          }),
        );
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [phase, requestWakeLock, t]);

  const cleanup = useCallback(() => {
    for (const timer of timersRef.current) clearTimeout(timer);
    timersRef.current = [];
    if (tickRef.current) clearInterval(tickRef.current);
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void audioContextRef.current?.close().catch(() => {});
    audioContextRef.current = null;
    void wakeLockRef.current?.release().catch(() => {});
    wakeLockRef.current = null;
  }, []);

  // Menandai komponen masih terpasang: start() menunggu izin mikrofon dan server, dan pengguna bisa
  // pindah halaman selama itu. Tanpa pemeriksaan ini mikrofon menyala tanpa ada yang mengendalikannya.
  const mountedRef = useRef(false);
  const stoppingRef = useRef(false);
  const lostRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanup();
    };
  }, [cleanup]);

  const enqueueUpload = useCallback((chunk: PendingChunk, persisted: boolean) => {
    setWaiting((n) => n + 1);
    queueRef.current = queueRef.current.then(async () => {
      try {
        await uploadChunk(chunk.recordingId, chunk.seq, chunk.blob, chunk);
        await removePending(chunk.recordingId, chunk.seq);
        setSaved((n) => n + 1);
      } catch {
        failedRef.current = true;
        // Tanpa salinan di perangkat, potongan ini tidak bisa diunggah ulang nanti.
        if (!persisted) lostRef.current = true;
      } finally {
        setWaiting((n) => n - 1);
      }
    });
  }, []);

  /** Satu perekam untuk seluruh sesi; setiap irisan 5 menit menjadi satu potongan. */
  const startStream = useCallback(
    (mimeType: string) => {
      const stream = streamRef.current;
      const recordingId = recordingIdRef.current;
      if (!stream || !recordingId) return;
      const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
      let seq = 0;
      let sliceStart = 0;
      // Penyimpanan berurutan supaya potongan masuk antrean unggah sesuai urutan.
      let saving = Promise.resolve();
      recorder.ondataavailable = (event) => {
        if (event.data.size === 0) return;
        const endMs = Math.round(clock());
        const chunk: PendingChunk = {
          recordingId,
          seq: seq++,
          blob: new Blob([event.data], { type: recorder.mimeType || "audio/webm" }),
          startMs: sliceStart,
          endMs,
          title: fields.title,
          savedAt: Date.now(),
        };
        sliceStart = endMs;
        // Gagal menyimpan ke IndexedDB (kuota penuh, mode privat) tidak boleh memutus rantai: potongan
        // tetap diunggah langsung dari memori, hanya tanpa cadangan di perangkat.
        saving = saving
          .then(() => savePending(chunk))
          .catch(() => false)
          .then((persisted) => enqueueUpload(chunk, persisted));
      };
      recorder.onerror = () => interruptRef.current();
      const stopped = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          // Irisan terakhir dikirim sebelum onstop; tunggu sampai tersimpan dan masuk antrean unggah. Baru sesudah itu
          // perekam dilepas dari daftar aktif, supaya stop() yang berjalan bersamaan selalu menunggunya.
          void saving.finally(() => {
            activeRef.current.delete(0);
            resolve();
            // Berhenti tanpa diminta (mis. browser di latar belakang): sisa yang terekam diselamatkan.
            if (!stoppingRef.current) interruptRef.current();
          });
        };
      });
      recorder.start(CHUNK_MS);
      activeRef.current.set(0, { recorder, stopped });
    },
    [clock, enqueueUpload, fields.title],
  );

  const startSegment = useCallback(
    (seq: number, mimeType: string) => {
      const stream = streamRef.current;
      const recordingId = recordingIdRef.current;
      if (!stream || !recordingId) return;
      const startMs = clock();
      const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
      const parts: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) parts.push(event.data);
      };
      recorder.onerror = () => interruptRef.current();
      const stopped = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          const chunk: PendingChunk = {
            recordingId,
            seq,
            blob: new Blob(parts, { type: recorder.mimeType || "audio/webm" }),
            startMs: Math.round(startMs),
            endMs: Math.round(clock()),
            title: fields.title,
            savedAt: Date.now(),
          };
          // Selesai dan dilepas dari daftar aktif hanya setelah potongan tersimpan dan masuk antrean unggah, supaya stop()
          // (termasuk karena gangguan) tidak mendahuluinya.
          void savePending(chunk)
            .catch(() => false)
            .then((persisted) => enqueueUpload(chunk, persisted))
            .finally(() => {
              activeRef.current.delete(seq);
              resolve();
            });
        };
      });
      // Perekam berikutnya mulai sebelum yang ini berhenti: tumpang-tindih menjaga kata di sambungan. Dihitung dari
      // waktu terekam, jadi setelah jeda sisa waktunya dijadwalkan ulang.
      const schedule = () => {
        const now = clock();
        if (!activeRef.current.has(seq + 1)) {
          timersRef.current.push(
            setTimeout(() => {
              if (!activeRef.current.has(seq + 1) && !stoppingRef.current) startSegment(seq + 1, mimeType);
            }, Math.max(0, startMs + CHUNK_MS - CHUNK_OVERLAP_MS - now)),
          );
        }
        timersRef.current.push(
          setTimeout(() => recorder.state !== "inactive" && recorder.stop(), Math.max(0, startMs + CHUNK_MS - now)),
        );
      };
      recorder.start();
      activeRef.current.set(seq, { recorder, stopped, reschedule: schedule });
      schedule();
    },
    [clock, enqueueUpload, fields.title],
  );

  const watchLevels = useCallback((stream: MediaStream) => {
    try {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      audioContextRef.current = context;
      const data = new Float32Array(analyser.fftSize);
      let last = 0;
      const tick = (now: number) => {
        if (now - last > 120 && pausedAtRef.current === null) {
          last = now;
          analyser.getFloatTimeDomainData(data);
          let sum = 0;
          for (const v of data) sum += v * v;
          const level = Math.min(1, Math.sqrt(sum / data.length) * 6);
          setLevels((prev) => [...prev.slice(1), Math.max(0.04, level)]);
        }
        frameRef.current = requestAnimationFrame(tick);
      };
      frameRef.current = requestAnimationFrame(tick);
    } catch {
      // Tanpa meteran suara pun rekaman tetap berjalan.
    }
  }, []);

  async function start() {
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
      if (!mountedRef.current) {
        cleanup();
        return;
      }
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
      if (!mountedRef.current) {
        cleanup();
        return;
      }
      recordingIdRef.current = created.id;
      stoppingRef.current = false;
      lostRef.current = false;
      failedRef.current = false;
      interruptedRef.current = false;
      mutedSinceRef.current = null;
      setMicMuted(false);
      setGapNote(null);
      watchTrack(stream);
      setSaved(0);
      setElapsed(0);
      pausedAtRef.current = null;
      pausedTotalRef.current = 0;
      setPaused(false);
      startRef.current = performance.now();
      if (created.layout === "stream") startStream(pickMimeType());
      else startSegment(0, pickMimeType());
      watchLevels(stream);
      void requestWakeLock();
      tickRef.current = setInterval(() => {
        const ms = clock();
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
            ? cause.message
            : t("Perekaman tidak bisa dimulai."),
      );
      setPhase("error");
    }
  }

  /** Mikrofon diambil aplikasi lain, izinnya dicabut, atau perekam browser berhenti: simpan dan proses yang sudah ada. */
  function interrupt() {
    // Setelah halaman ditinggalkan, pembersihan mematikan mikrofon dan perekam ikut berhenti: itu bukan gangguan.
    // Potongan yang sudah ada tetap di perangkat untuk diunggah dari halaman Rekam.
    if (!mountedRef.current || stoppingRef.current || !recordingIdRef.current) return;
    interruptedRef.current = true;
    void stop();
  }
  useEffect(() => {
    interruptRef.current = interrupt;
  });
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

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
      if (since !== null && performance.now() - since >= NOTABLE_GAP_MS && pausedAtRef.current === null) {
        // Terjemahan terbaru (bahasa bisa diganti selama merekam); bernama `t` supaya kuncinya terkumpul tes kamus.
        const t = tRef.current;
        setGapNote(
          t("Mikrofon sempat tidak menerima suara sekitar {durasi}; bagian itu kosong di rekaman.", {
            durasi: formatDuration(performance.now() - since, t),
          }),
        );
      }
    });
  }

  /** Menjeda semua perekam aktif; jam dan pergantian potongan ikut berhenti. */
  function pause() {
    if (pausedAtRef.current !== null || stoppingRef.current) return;
    for (const timer of timersRef.current) clearTimeout(timer);
    timersRef.current = [];
    for (const { recorder } of activeRef.current.values()) if (recorder.state === "recording") recorder.pause();
    pausedAtRef.current = performance.now();
    setPaused(true);
    setGapNote(null);
  }

  /** Melanjutkan ke rekaman yang sama. */
  function resume() {
    const at = pausedAtRef.current;
    if (at === null || stoppingRef.current) return;
    pausedTotalRef.current += performance.now() - at;
    pausedAtRef.current = null;
    // Bisu atau halaman tersembunyi selama jeda bukan bagian yang hilang dari rekaman.
    if (mutedSinceRef.current !== null) mutedSinceRef.current = performance.now();
    if (hiddenSinceRef.current !== null) hiddenSinceRef.current = performance.now();
    for (const { recorder, reschedule } of activeRef.current.values()) {
      if (recorder.state === "paused") recorder.resume();
      reschedule?.();
    }
    setPaused(false);
  }

  async function stop() {
    // Batas durasi dan tombol bisa memanggil ini bersamaan; cukup satu kali.
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    setPhase("stopping");
    for (const timer of timersRef.current) clearTimeout(timer);
    timersRef.current = [];
    const durationMs = clock();
    const active = [...activeRef.current.values()];
    for (const { recorder } of active) if (recorder.state !== "inactive") recorder.stop();
    await Promise.all(active.map((a) => a.stopped));
    cleanup();
    // Tunggu semua potongan terunggah (antreannya berurutan).
    await queueRef.current;
    const recordingId = recordingIdRef.current;
    if (!recordingId) return;
    if (failedRef.current) {
      setError(
        lostRef.current
          ? t("Sebagian rekaman gagal di-upload dan tidak sempat tersimpan di perangkat ini, jadi bagian itu hilang. Periksa koneksi lalu rekam ulang.")
          : t("Sebagian rekaman belum ter-upload. Rekaman aman tersimpan di perangkat ini; upload ulang di bawah."),
      );
      setLeftovers(await listPending());
      setPhase("error");
      return;
    }
    try {
      await finishRecording(recordingId, durationMs);
      router.push(`/rekaman/${recordingId}${interruptedRef.current ? "?terhenti=1" : ""}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Rekaman tidak bisa diproses."));
      setPhase("error");
    }
  }

  /** Mengunggah potongan yang tertinggal dari sesi sebelumnya, lalu memulai pemrosesannya. */
  async function recover() {
    setRecovering(true);
    setError(null);
    const groups = new Map<string, PendingChunk[]>();
    for (const chunk of leftovers) groups.set(chunk.recordingId, [...(groups.get(chunk.recordingId) ?? []), chunk]);
    let lastId: string | null = null;
    try {
      for (const [recordingId, chunks] of groups) {
        for (const chunk of chunks.sort((a, b) => a.seq - b.seq)) {
          await uploadChunk(recordingId, chunk.seq, chunk.blob, chunk);
          await removePending(recordingId, chunk.seq);
        }
        await finishRecording(recordingId, Math.max(...chunks.map((c) => c.endMs))).catch(() => {});
        lastId = recordingId;
      }
      setLeftovers([]);
      if (lastId) router.push(`/rekaman/${lastId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Upload ulang gagal. Coba lagi."));
      setLeftovers(await listPending());
    } finally {
      setRecovering(false);
    }
  }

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
  return (
    <div className="flex flex-col gap-6">
      {leftovers.length > 0 && phase !== "recording" && (
        <div className="flex flex-col gap-3 rounded-xl border border-kunyit/50 bg-accent px-5 py-4 text-accent-foreground sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            {t("Ada {n} potongan rekaman “{judul}” yang belum ter-upload di perangkat ini.", {
              n: leftovers.length,
              judul: leftovers[0].title || t("tanpa judul"),
            })}
          </p>
          <Button className="h-10 shrink-0 gap-2 px-4" onClick={recover} disabled={recovering}>
            {recovering && <Spinner />}
            {recovering ? t("Mengupload…") : t("Upload dan proses")}
          </Button>
        </div>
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
            onClick={start}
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
