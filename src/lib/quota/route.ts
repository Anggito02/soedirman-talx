import { jsonError } from "@/lib/api/server";
import { returnAiQuota, takeAiQuota } from "./store";

/** Batas harian di rute API (docs/PLAN.md bagian 39). Hanya untuk kode server. */

export function aiQuotaExceeded(): Response {
  return jsonError(429, "Batas hari ini sudah tercapai: 20 permintaan AI tambahan per hari. Coba lagi besok.");
}

export function recordingQuotaExceeded(): Response {
  return jsonError(429, "Batas hari ini sudah tercapai: 10 rekaman atau 5 jam audio per hari. Coba lagi besok.");
}

/** Mengembalikan jatah yang tidak jadi dipakai; kegagalannya hanya dicatat, tidak mengubah balasan. */
export async function giveBackAiQuota(databaseUrl: string, userId: string): Promise<void> {
  await returnAiQuota(databaseUrl, userId).catch((cause: unknown) =>
    console.error("jatah harian gagal dikembalikan", { error: cause instanceof Error ? cause.name : "unknown" }),
  );
}

/**
 * Menjalankan pekerjaan yang memulai proses AI di belakang dengan satu jatah harian. Jatah kembali bila pekerjaannya
 * ditolak atau gagal dimulai. Jangan dipakai untuk rute yang memanggil AI di permintaan itu juga: kegagalannya sudah
 * memakai AI, jadi jatahnya tidak boleh kembali.
 */
export async function withAiQuota(databaseUrl: string, userId: string, work: () => Promise<Response>): Promise<Response> {
  if (!(await takeAiQuota(databaseUrl, userId))) return aiQuotaExceeded();
  let response: Response | undefined;
  try {
    response = await work();
    return response;
  } finally {
    if (!response?.ok) await giveBackAiQuota(databaseUrl, userId);
  }
}
