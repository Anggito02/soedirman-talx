import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { recordings } from "@/lib/db/schema";
import { databaseUrl, isUuid, jsonError, requireUser, startPipeline } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/**
 * Mengulang pemrosesan rekaman yang gagal, atau yang macet (masih "diproses" tanpa perubahan lebih dari 30 menit).
 * Alur berantai melewati tahap yang sudah tersimpan, jadi pekerjaan tidak diulang dari nol (docs/PLAN.md bagian 26).
 */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const updated = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .update(recordings)
      .set({ status: "queued", progress: "Menunggu giliran", error: null })
      .where(
        and(
          eq(recordings.id, id),
          or(
            eq(recordings.status, "failed"),
            and(
              inArray(recordings.status, ["queued", "transcribing", "summarizing"]),
              lt(recordings.updatedAt, sql`now() - interval '30 minutes'`),
            ),
          ),
        ),
      )
      .returning({ id: recordings.id }),
  );
  if (updated.length === 0) return jsonError(409, "Hanya rekaman yang gagal atau macet yang bisa diproses ulang.");
  await startPipeline(id, user.id);
  return Response.json({ status: "queued" }, { status: 202 });
}
