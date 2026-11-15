"use client";

import { CHUNK_OVERLAP_MS } from "@/lib/pipeline/parts";
import { CHUNK_MS } from "@/lib/recordings/limits";
import { chunkRanges, encodePcm16, encodeWav, wavHeader } from "./wav";

/** Laju sampel yang cukup untuk ucapan dan dipakai model transkripsi. */
const TARGET_RATE = 16_000;

/** Durasi file audio atau video menurut browser, atau `null` bila browser tidak bisa membacanya. */
export function readDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const media = document.createElement(file.type.startsWith("video/") ? "video" : "audio");
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      media.removeAttribute("src");
      resolve(value);
    };
    media.preload = "metadata";
    media.onloadedmetadata = () => done(Number.isFinite(media.duration) ? Math.round(media.duration * 1000) : null);
    media.onerror = () => done(null);
    setTimeout(() => done(null), 15_000);
    media.src = url;
  });
}

export interface SplitChunk {
  blob: Blob;
  startMs: number;
  endMs: number;
}

/**
 * Membuka file di browser, mengubahnya menjadi mono 16 kHz, lalu memotongnya per 5 menit dengan
 * tumpang-tindih 2 detik (sama dengan rekam langsung). Seluruh audio dibuka di memori, jadi hanya
 * dipakai untuk file sampai BROWSER_SPLIT_MAX_DURATION_MS (uji teknis 3).
 */
export async function splitToWavChunks(file: File, onProgress?: (label: string) => void): Promise<SplitChunk[]> {
  const { mono, rate } = await decodeMono(file, onProgress);
  const ranges = chunkRanges(mono.length, Math.round((CHUNK_MS / 1000) * rate), Math.round((CHUNK_OVERLAP_MS / 1000) * rate));
  return ranges.map((range, i) => {
    onProgress?.(`Memotong bagian ${i + 1} dari ${ranges.length}`);
    return {
      blob: new Blob([encodeWav(mono.subarray(range.start, range.end), rate)], { type: "audio/wav" }),
      startMs: Math.round((range.start / rate) * 1000),
      endMs: Math.round((range.end / rate) * 1000),
    };
  });
}

async function decodeMono(file: File, onProgress?: (label: string) => void): Promise<{ mono: Float32Array; rate: number }> {
  onProgress?.("Membuka audio");
  const context = new OfflineAudioContext(1, 1, TARGET_RATE);
  const decoded = await context.decodeAudioData(await file.arrayBuffer());
  const length = decoded.length;
  const mono = new Float32Array(length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const data = decoded.getChannelData(channel);
    for (let i = 0; i < length; i++) mono[i] += data[i] / decoded.numberOfChannels;
  }
  return { mono, rate: decoded.sampleRate };
}

/**
 * Seperti `splitToWavChunks`, tetapi untuk tata letak satu aliran (docs/PLAN.md bagian 19): potongan
 * tidak tumpang-tindih dan bila disambung berurutan menjadi satu berkas WAV utuh. Hanya potongan
 * pertama yang membawa kepala WAV.
 */
export async function splitToWavStream(file: File, onProgress?: (label: string) => void): Promise<SplitChunk[]> {
  const { mono, rate } = await decodeMono(file, onProgress);
  const ranges = chunkRanges(mono.length, Math.round((CHUNK_MS / 1000) * rate), 0);
  return ranges.map((range, i) => {
    onProgress?.(`Memotong bagian ${i + 1} dari ${ranges.length}`);
    const pcm = encodePcm16(mono.subarray(range.start, range.end));
    return {
      blob: new Blob(i === 0 ? [wavHeader(mono.length, rate), pcm] : [pcm], { type: "audio/wav" }),
      startMs: Math.round((range.start / rate) * 1000),
      endMs: Math.round((range.end / rate) * 1000),
    };
  });
}
