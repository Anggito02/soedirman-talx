import { and, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { recordings } from "@/lib/db/schema";
import { databaseUrl, isUuid, jsonError, requireUser, startPipeline } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Mengulang pemrosesan rekaman yang gagal. Tahap yang sudah selesai disimpan, jadi pekerjaan tidak diulang dari nol. */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const updated = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .update(recordings)
      .set({ status: "queued", progress: "Menunggu giliran", error: null })
      .where(and(eq(recordings.id, id), eq(recordings.status, "failed")))
      .returning({ id: recordings.id }),
  );
  if (updated.length === 0) return jsonError(409, "Hanya rekaman yang gagal yang bisa diproses ulang.");
  await startPipeline(id, user.id);
  return Response.json({ status: "queued" }, { status: 202 });
}
