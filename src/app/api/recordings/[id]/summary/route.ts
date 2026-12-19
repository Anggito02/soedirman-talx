import { z } from "zod";
import { withAiQuota } from "@/lib/quota/route";
import { requestResummary, requestSummary, undoQueued } from "@/lib/recordings/summary-request";
import { databaseUrl, isUuid, jsonError, requireUser, startPipeline } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  sessionType: z.enum(["learning", "interview", "meeting", "other"]).optional(),
  // "Susun ulang summary" setelah rekaman masuk atau keluar dari Main Brain (docs/PLAN.md bagian 30).
  ulang: z.literal(true).optional(),
});

/**
 * Tombol "Buat summary" (docs/PLAN.md bagian 29): hanya pemilik, hanya untuk rekaman berstatus "Transkrip siap".
 * Jenis sesi yang dikoreksi di panel ikut disimpan.
 * Rantai baru melewati transkripsi karena transkripnya sudah tersimpan, lalu menyusun ekstraksi, summary, dan
 * tahap sesudahnya.
 *
 * Dengan `ulang`: "Susun ulang summary" (bagian 30), hanya bila konteks summary dasar tidak lagi cocok dengan
 * keanggotaan Main Brain. Ekstraksi yang tersimpan dipakai lagi; hanya summary dan bagian khusus yang disusun.
 *
 * Bila rantai gagal dimulai, status rekaman dikembalikan (bagian 36), jadi tombolnya bisa diklik lagi.
 */
export async function POST(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return jsonError(400, "Jenis sesi tidak dikenal.");
  if (parsed.data.ulang) return withAiQuota(databaseUrl(), user.id, () => resummarize(id, user.id));
  if (!(await requestSummary(databaseUrl(), user.id, id, parsed.data))) {
    return jsonError(409, "Summary rekaman ini sudah diminta atau transkripnya belum siap.");
  }
  return start(id, user.id, "transcribed");
}

async function resummarize(id: string, userId: string): Promise<Response> {
  const outcome = await requestResummary(databaseUrl(), userId, id);
  if (outcome === "jeda") {
    return jsonError(429, "Summary rekaman ini baru saja disusun. Coba susun ulang lagi sekitar 10 menit lagi.");
  }
  if (outcome !== "antre") {
    return jsonError(409, "Summary rekaman ini tidak perlu disusun ulang, atau sedang diproses.");
  }
  return start(id, userId, "done", { resummarize: true });
}

async function start(id: string, userId: string, previous: "transcribed" | "done", options: { resummarize?: boolean } = {}) {
  try {
    await startPipeline(id, userId, options);
  } catch (cause) {
    console.error("rantai summary gagal dimulai", { recordingId: id, error: cause instanceof Error ? cause.name : "unknown" });
    await undoQueued(databaseUrl(), userId, id, previous);
    return jsonError(503, "Pemrosesan belum bisa dimulai. Coba lagi sebentar lagi.");
  }
  return Response.json({ status: "queued" }, { status: 202 });
}
