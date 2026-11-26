"use client";

import type { SessionTypeValue } from "./limits";

/** Pemanggil API rekaman dari browser. */

export class UploadError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "UploadError";
  }
}

async function errorMessage(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `Permintaan gagal (${response.status}).`;
}

export interface NewRecording {
  title: string;
  sessionType: SessionTypeValue;
  source: "recorded" | "uploaded";
  languageHint?: string | null;
  originalFilename?: string | null;
  recordedAt?: string | null;
  /** "stream" diminta bila potongan adalah irisan dari satu berkas; server bisa menolaknya. */
  layout?: RecordingLayout;
  /** Brain tambahan selain Main Brain; yang tidak boleh disunting diabaikan server. */
  brainIds?: string[];
  /** Masuk Main Brain (docs/PLAN.md bagian 30). Tanpa nilai, server memasukkannya seperti dulu. */
  mainBrain?: boolean;
}

export type RecordingLayout = "standalone" | "stream";

/** Membuat rekaman; tata letak yang dikembalikan adalah keputusan server dan wajib diikuti. */
export async function createRecording(input: NewRecording): Promise<{ id: string; layout: RecordingLayout }> {
  const response = await fetch("/api/recordings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...input, languageHint: input.languageHint || null }),
  });
  if (!response.ok) throw new UploadError(await errorMessage(response), response.status);
  return (await response.json()) as { id: string; layout: RecordingLayout };
}

/** Galat yang tidak akan berubah bila dicoba lagi (file salah, ukuran, hak akses). */
const FINAL_STATUS = new Set([400, 401, 403, 404, 409, 411, 413, 415]);

function putOnce(
  url: string,
  body: Blob,
  onProgress?: (fraction: number) => void,
): Promise<{ ok: boolean; status: number; error?: string }> {
  // XMLHttpRequest dipakai karena fetch belum memberi kemajuan unggah di semua browser.
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      let error: string | undefined;
      try {
        error = (JSON.parse(xhr.responseText) as { error?: string }).error;
      } catch {
        error = undefined;
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, error });
    };
    xhr.onerror = () => resolve({ ok: false, status: 0 });
    xhr.ontimeout = () => resolve({ ok: false, status: 0 });
    xhr.timeout = 10 * 60_000;
    xhr.send(body);
  });
}

/**
 * Mengunggah satu potongan, mencoba ulang dengan jeda bertambah bila koneksi putus.
 * Server menimpa potongan dengan nomor yang sama, jadi mengulang selalu aman.
 */
export async function uploadChunk(
  recordingId: string,
  seq: number,
  blob: Blob,
  position: { startMs: number; endMs?: number | null },
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const params = new URLSearchParams({ startMs: String(Math.round(position.startMs)) });
  if (position.endMs != null) params.set("endMs", String(Math.round(position.endMs)));
  const url = `/api/recordings/${recordingId}/chunks/${seq}?${params}`;
  let lastError = "Koneksi terputus.";
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, Math.min(30_000, 2_000 * 2 ** (attempt - 1))));
    const result = await putOnce(url, blob, onProgress);
    if (result.ok) return;
    lastError = result.error ?? (result.status === 0 ? "Koneksi terputus." : `Upload gagal (${result.status}).`);
    if (FINAL_STATUS.has(result.status)) throw new UploadError(lastError, result.status);
  }
  throw new UploadError(lastError, 0);
}

export async function finishRecording(recordingId: string, durationMs?: number | null): Promise<void> {
  const response = await fetch(`/api/recordings/${recordingId}/finish`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ durationMs: durationMs ? Math.round(durationMs) : null }),
  });
  if (!response.ok) throw new UploadError(await errorMessage(response), response.status);
}
