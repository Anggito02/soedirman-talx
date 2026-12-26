import { z } from "zod";
import { MAX_DURATION_MS } from "@/lib/recordings/limits";

/** Isian API v1 (docs/PLAN.md bagian 41.3); dipakai rute dan dokumen OpenAPI, jadi keduanya tidak bisa berbeda. */

export const createRecordingBody = z
  .object({
    title: z.string().trim().min(1).max(200).describe("Judul rekaman"),
    sessionType: z.enum(["learning", "interview", "meeting", "other"]).default("other").describe("Jenis sesi"),
    languageHint: z.enum(["id", "jv", "su"]).nullable().optional().describe("Bahasa: id (Indonesia), jv (Jawa), su (Sunda)"),
    recordedAt: z.iso.datetime({ offset: true }).nullable().optional().describe("Waktu sesi sebenarnya (ISO 8601)"),
    layout: z
      .enum(["standalone", "stream"])
      .default("standalone")
      .describe("standalone: tiap potongan berkas audio utuh. stream: irisan berurutan dari satu berkas (hanya untuk bahasa Indonesia)"),
    autoSummary: z
      .boolean()
      .optional()
      .describe("Bila true, summary langsung dibuat setelah transkripsi selesai tanpa menunggu tombol Buat summary; bila tidak diisi, mengikuti pengaturan pengguna"),
  })
  .strict();

export const finishRecordingBody = z
  .object({ durationMs: z.number().int().positive().max(MAX_DURATION_MS).nullable().optional().describe("Durasi total rekaman dalam milidetik") })
  .strict();

/** `Idempotency-Key`: 1–100 huruf yang aman. */
export const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{1,100}$/;
