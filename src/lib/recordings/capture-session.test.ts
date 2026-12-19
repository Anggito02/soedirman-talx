import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CaptureSession } from "./capture-session";
import { CHUNK_MS } from "./limits";
import type { PendingChunk } from "./pending-store";

/** Perekam tiruan: `start(irisan)` menyerahkan data tiap irisan, dan `stop()` menyerahkan sisanya. */
class FakeRecorder {
  static all: FakeRecorder[] = [];
  static isTypeSupported = () => true;
  state: "inactive" | "recording" | "paused" = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    FakeRecorder.all.push(this);
  }
  start(slice?: number) {
    this.state = "recording";
    if (slice) this.timer = setInterval(() => this.state === "recording" && this.emit(), slice);
  }
  pause() {
    this.state = "paused";
  }
  resume() {
    this.state = "recording";
  }
  stop() {
    clearInterval(this.timer);
    this.state = "inactive";
    this.emit();
    this.onstop?.();
  }
  private emit() {
    this.ondataavailable?.({ data: new Blob(["x"]) });
  }
}

describe("CaptureSession", () => {
  let chunks: PendingChunk[];
  let interrupts: number;

  const session = () =>
    new CaptureSession({} as MediaStream, {
      recordingId: "r",
      title: "Uji",
      onChunk: async (chunk) => {
        chunks.push(chunk);
      },
      onInterrupt: () => {
        interrupts += 1;
      },
    });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"] });
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    FakeRecorder.all = [];
    chunks = [];
    interrupts = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("satu aliran: satu perekam, irisan berurutan tanpa celah", async () => {
    const s = session();
    s.start("stream");
    await vi.advanceTimersByTimeAsync(CHUNK_MS + 60_000);
    expect(await s.stop()).toBe(CHUNK_MS + 60_000);
    expect(FakeRecorder.all).toHaveLength(1);
    expect(chunks.map((c) => [c.seq, c.startMs, c.endMs])).toEqual([
      [0, 0, CHUNK_MS],
      [1, CHUNK_MS, CHUNK_MS + 60_000],
    ]);
    expect(interrupts).toBe(0);
  });

  it("berdiri sendiri: perekam berikutnya mulai dua detik sebelum yang lama berhenti", async () => {
    const s = session();
    s.start("standalone");
    await vi.advanceTimersByTimeAsync(CHUNK_MS - 1_000);
    expect(FakeRecorder.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(61_000);
    await s.stop();
    expect(chunks.map((c) => [c.seq, c.startMs, c.endMs])).toEqual([
      [0, 0, CHUNK_MS],
      [1, CHUNK_MS - 2_000, CHUNK_MS + 60_000],
    ]);
  });

  it("masa jeda tidak dihitung, dan pergantian potongan dijadwalkan ulang", async () => {
    const s = session();
    s.start("standalone");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.pause()).toBe(true);
    expect(s.pause()).toBe(false);
    await vi.advanceTimersByTimeAsync(CHUNK_MS);
    expect(s.elapsed()).toBe(60_000);
    expect(FakeRecorder.all).toHaveLength(1);
    expect(s.resume()).toBe(true);
    await vi.advanceTimersByTimeAsync(CHUNK_MS - 60_000);
    expect(chunks.map((c) => c.endMs)).toEqual([CHUNK_MS]);
    expect(await s.stop()).toBe(CHUNK_MS);
  });

  it("perekam yang berhenti sendiri menyimpan sisanya lalu melapor sekali", async () => {
    const s = session();
    s.start("stream");
    await vi.advanceTimersByTimeAsync(30_000);
    FakeRecorder.all[0].stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(chunks.map((c) => c.endMs)).toEqual([30_000]);
    expect(interrupts).toBe(1);
  });
});
