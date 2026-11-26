import { z } from "zod";
import { requestSummary } from "@/lib/recordings/summary-request";
import { databaseUrl, isUuid, jsonError, requireUser, startPipeline } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

const bodySchema = z.object({ sessionType: z.enum(["learning", "interview", "meeting", "other"]).optional() });

/**
 * Tombol "Buat summary" (docs/PLAN.md bagian 29): hanya pemilik, hanya untuk rekaman berstatus "Transkrip siap".
 * Jenis sesi yang dikoreksi di panel ikut disimpan.
 * Rantai baru melewati transkripsi karena transkripnya sudah tersimpan, lalu menyusun ekstraksi, summary, dan
 * tahap sesudahnya.
 */
export async function POST(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return jsonError(400, "Jenis sesi tidak dikenal.");
  if (!(await requestSummary(databaseUrl(), user.id, id, parsed.data))) {
    return jsonError(409, "Summary rekaman ini sudah diminta atau transkripnya belum siap.");
  }
  await startPipeline(id, user.id);
  return Response.json({ status: "queued" }, { status: 202 });
}
