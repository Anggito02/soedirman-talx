/**
 * Status rekaman, satu sumber untuk enum database, validasi pembacaan, dan tampilan (temuan LOW release-gate bagian
 * 29/30). Modul murni tanpa akses database, jadi aman diimpor komponen browser.
 */
export const RECORDING_STATUSES = [
  "uploading",
  "queued",
  "transcribing",
  "summarizing",
  "done",
  "failed",
  /** Transkrip selesai, summary menunggu tombol "Buat summary" (docs/PLAN.md bagian 29). */
  "transcribed",
] as const;

export type RecordingStatus = (typeof RECORDING_STATUSES)[number];

/** Status yang masih diproses: halaman memantau, dan yang tidak berubah 45 menit dianggap macet. */
export const WORKING_STATUSES = ["queued", "transcribing", "summarizing"] as const satisfies readonly RecordingStatus[];
