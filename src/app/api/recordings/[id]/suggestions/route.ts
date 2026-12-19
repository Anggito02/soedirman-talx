import { env } from "cloudflare:workers";
import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { aiRunner } from "@/lib/ai/workers-ai";
import { textGenerator } from "@/lib/ai/text";
import { aiSuggestDeps } from "@/lib/connections/ai";
import { listSuggestions } from "@/lib/connections/store";
import { suggestConnections } from "@/lib/connections/suggest";
import { readOwnRecording } from "@/lib/recordings/store";
import { aiQuotaExceeded } from "@/lib/quota/route";
import { takeAiQuota } from "@/lib/quota/store";

/**
 * Mencari saran koneksi untuk rekaman ini sekarang (docs/PLAN.md bagian 11), lalu mengembalikan saran yang menunggu.
 * Hanya pemilik rekaman: saran adalah ajakan memasukkan rekamannya sendiri ke brain lain (aturan 4).
 */
export const POST = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const own = await readOwnRecording(db, user.id, id);
  if (!own) return jsonError(404, "Rekaman tidak ditemukan.");
  if (own.status !== "done") return jsonError(409, "Saran koneksi bisa dicari setelah rekaman selesai diproses.");
  if (!(await takeAiQuota(db, user.id))) return aiQuotaExceeded();
  try {
    const result = await suggestConnections(db, user.id, id, aiSuggestDeps(aiRunner(env.AI), textGenerator(env), db, user.id, id));
    return Response.json({ ...result, suggestions: await listSuggestions(db, user.id, id) });
  } catch (cause) {
    console.error("cari saran koneksi gagal", { recordingId: id, error: cause instanceof Error ? cause.name : "unknown" });
    return jsonError(502, "Saran koneksi gagal dicari. Coba lagi beberapa saat lagi.");
  }
});
