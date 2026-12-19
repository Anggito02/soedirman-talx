import { CHUNK_OVERLAP_MS } from "@/lib/pipeline/parts";
import { CHUNK_MS } from "./limits";
import type { PendingChunk } from "./pending-store";

/**
 * Perekaman satu sesi dari satu aliran mikrofon (docs/PLAN.md bagian 7, 19, dan 26). Tidak bergantung pada React.
 * Ada dua cara memotong:
 * - Satu aliran (bila transkripsinya memisahkan pembicara): satu perekam berjalan terus dan menyerahkan irisan tiap
 *   5 menit. Irisan yang disambung berurutan adalah satu file utuh, jadi label pembicara konsisten di seluruh rekaman.
 * - Berdiri sendiri (bahasa Jawa dan Sunda, Whisper): setiap 5 menit perekam baru dimulai 2 detik sebelum yang lama
 *   berhenti, sehingga tiap potongan adalah file utuh dan tidak ada kata yang hilang di sambungan.
 *
 * Jeda: semua perekam aktif di-`pause()`, dan semua waktu (jam, posisi potongan, durasi akhir) dihitung dari
 * `elapsed()`, yaitu waktu yang benar-benar terekam tanpa masa jeda.
 */

/** Format rekaman yang didukung browser ini, dengan urutan prioritas. */
function pickMimeType(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

export interface CaptureOptions {
  recordingId: string;
  title: string;
  /** Menyimpan satu potongan dan memasukkannya ke antrean unggah. Tidak boleh menolak (reject). */
  onChunk: (chunk: PendingChunk) => Promise<void>;
  /** Perekam berhenti atau gagal tanpa diminta. */
  onInterrupt: () => void;
}

interface ActiveRecorder {
  recorder: MediaRecorder;
  /** Selesai setelah potongan terakhirnya tersimpan. */
  stopped: Promise<void>;
  /** Menjadwalkan ulang pergantian potongan berdiri sendiri setelah jeda. */
  reschedule?: () => void;
}

export class CaptureSession {
  private readonly mimeType = pickMimeType();
  private readonly startedAt = performance.now();
  private pausedAt: number | null = null;
  private pausedTotal = 0;
  private stopping = false;
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private readonly active = new Map<number, ActiveRecorder>();

  constructor(
    private readonly stream: MediaStream,
    private readonly options: CaptureOptions,
  ) {}

  start(layout: "stream" | "standalone"): void {
    if (layout === "stream") this.startStream();
    else this.startSegment(0);
  }

  /** Waktu terekam sejak mulai, tanpa masa jeda. */
  elapsed(): number {
    return (this.pausedAt ?? performance.now()) - this.startedAt - this.pausedTotal;
  }

  get paused(): boolean {
    return this.pausedAt !== null;
  }

  /** Menjeda semua perekam aktif; jam dan pergantian potongan ikut berhenti. `false` bila tidak bisa dijeda. */
  pause(): boolean {
    if (this.paused || this.stopping) return false;
    this.clearTimers();
    for (const { recorder } of this.active.values()) if (recorder.state === "recording") recorder.pause();
    this.pausedAt = performance.now();
    return true;
  }

  /** Melanjutkan ke rekaman yang sama. `false` bila sedang tidak dijeda. */
  resume(): boolean {
    if (this.pausedAt === null || this.stopping) return false;
    this.pausedTotal += performance.now() - this.pausedAt;
    this.pausedAt = null;
    for (const { recorder, reschedule } of this.active.values()) {
      if (recorder.state === "paused") recorder.resume();
      reschedule?.();
    }
    return true;
  }

  /** Menghentikan perekaman dan menunggu semua potongan tersimpan. @returns lama rekaman dalam milidetik. */
  async stop(): Promise<number> {
    this.stopping = true;
    this.clearTimers();
    const durationMs = this.elapsed();
    const active = [...this.active.values()];
    for (const { recorder } of active) if (recorder.state !== "inactive") recorder.stop();
    await Promise.all(active.map((a) => a.stopped));
    return durationMs;
  }

  clearTimers(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  private newRecorder(): MediaRecorder {
    const recorder = new MediaRecorder(this.stream, {
      ...(this.mimeType ? { mimeType: this.mimeType } : {}),
      audioBitsPerSecond: 32_000,
    });
    recorder.onerror = () => this.options.onInterrupt();
    return recorder;
  }

  private chunk(recorder: MediaRecorder, seq: number, parts: Blob[], startMs: number, endMs: number): PendingChunk {
    return {
      recordingId: this.options.recordingId,
      seq,
      blob: new Blob(parts, { type: recorder.mimeType || "audio/webm" }),
      startMs: Math.round(startMs),
      endMs: Math.round(endMs),
      title: this.options.title,
      savedAt: Date.now(),
    };
  }

  /** Satu perekam untuk seluruh sesi; setiap irisan 5 menit menjadi satu potongan. */
  private startStream(): void {
    const recorder = this.newRecorder();
    let seq = 0;
    let sliceStart = 0;
    // Penyimpanan berurutan supaya potongan masuk antrean unggah sesuai urutan.
    let saving = Promise.resolve();
    recorder.ondataavailable = (event) => {
      if (event.data.size === 0) return;
      const chunk = this.chunk(recorder, seq++, [event.data], sliceStart, this.elapsed());
      sliceStart = chunk.endMs;
      saving = saving.then(() => this.options.onChunk(chunk));
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => {
        // Irisan terakhir dikirim sebelum onstop; tunggu sampai tersimpan dan masuk antrean unggah. Baru sesudah itu
        // perekam dilepas dari daftar aktif, supaya stop() yang berjalan bersamaan selalu menunggunya.
        void saving.finally(() => {
          this.active.delete(0);
          resolve();
          // Berhenti tanpa diminta (mis. browser di latar belakang): sisa yang terekam diselamatkan.
          if (!this.stopping) this.options.onInterrupt();
        });
      };
    });
    recorder.start(CHUNK_MS);
    this.active.set(0, { recorder, stopped });
  }

  /** Satu perekam untuk satu potongan utuh; perekam berikutnya dimulai sebelum yang ini berhenti. */
  private startSegment(seq: number): void {
    const startMs = this.elapsed();
    const recorder = this.newRecorder();
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) parts.push(event.data);
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => {
        // Selesai dan dilepas dari daftar aktif hanya setelah potongan tersimpan dan masuk antrean unggah, supaya stop()
        // (termasuk karena gangguan) tidak mendahuluinya.
        void this.options.onChunk(this.chunk(recorder, seq, parts, startMs, this.elapsed())).finally(() => {
          this.active.delete(seq);
          resolve();
        });
      };
    });
    // Tumpang-tindih menjaga kata di sambungan. Dihitung dari waktu terekam, jadi setelah jeda sisa waktunya
    // dijadwalkan ulang.
    const schedule = () => {
      const left = startMs + CHUNK_MS - this.elapsed();
      if (!this.active.has(seq + 1)) {
        this.timers.push(
          setTimeout(() => {
            if (!this.active.has(seq + 1) && !this.stopping) this.startSegment(seq + 1);
          }, Math.max(0, left - CHUNK_OVERLAP_MS)),
        );
      }
      this.timers.push(setTimeout(() => recorder.state !== "inactive" && recorder.stop(), Math.max(0, left)));
    };
    recorder.start();
    this.active.set(seq, { recorder, stopped, reschedule: schedule });
    schedule();
  }
}
