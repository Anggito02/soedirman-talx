import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { recordings } from "@/lib/db/schema";
import { withAiQuota } from "@/lib/quota/route";
import { WORKING_STATUSES } from "@/lib/recordings/status";
import { databaseUrl, isUuid, jsonError, requireUser, startPipeline } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/**
 * Mengulang pemrosesan rekaman yang gagal, atau yang macet (masih "diproses" tanpa perubahan lebih dari 45 menit).
 * Alur berantai melewati tahap yang sudah tersimpan, jadi pekerjaan tidak diulang dari nol (docs/PLAN.md bagian 26).
 *
 * Ambangnya harus lebih lama dari langkah terpanjang yang tidak memperbarui rekaman: transkripsi satu berkas boleh
 * berjalan 30 menit per percobaan. Kalau lebih pendek, rekaman yang masih diproses tampil macet, dan "Proses ulang"
 * menjalankan rantai kedua.
 */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  return withAiQuota(databaseUrl(), user.id, () => retry(id, user.id));
}

async function retry(id: string, userId: string): Promise<Response> {
  const updated = await withUser(databaseUrl(), userId, (tx) =>
    tx
      .update(recordings)
      .set({ status: "queued", progress: "Menunggu giliran", error: null })
      .where(
        and(
          eq(recordings.id, id),
          or(
            eq(recordings.status, "failed"),
            and(
              inArray(recordings.status, [...WORKING_STATUSES]),
              lt(recordings.updatedAt, sql`now() - interval '45 minutes'`),
            ),
          ),
        ),
      )
      .returning({ id: recordings.id, resummaryPending: recordings.resummaryPending }),
  );
  if (updated.length === 0) return jsonError(409, "Hanya rekaman yang gagal atau macet yang bisa diproses ulang.");
  // Susun ulang summary yang gagal di tengah dilanjutkan sebagai susun ulang (docs/PLAN.md bagian 38).
  await startPipeline(id, userId, { resummarize: updated[0].resummaryPending });
  return Response.json({ status: "queued" }, { status: 202 });
}
