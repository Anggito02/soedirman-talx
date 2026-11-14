import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { withUser } from "@/lib/db/client";
import { recordingChunks, recordings } from "@/lib/db/schema";
import { MAX_DURATION_MS } from "@/lib/recordings/limits";
import { databaseUrl, isUuid, jsonError, requireUser, startPipeline } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

const finishSchema = z.object({ durationMs: z.number().int().positive().max(MAX_DURATION_MS).nullable().optional() });

/** Menandai unggahan selesai dan memulai pemrosesan. Hanya berlaku sekali per rekaman. */
export async function POST(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const parsed = finishSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return jsonError(400, "Durasi rekaman tidak sah.");

  const outcome = await withUser(databaseUrl(), user.id, async (tx) => {
    const [{ chunks }] = await tx
      .select({ chunks: count() })
      .from(recordingChunks)
      .where(eq(recordingChunks.recordingId, id));
    if (chunks === 0) return "empty" as const;
    // Hanya rekaman yang masih "uploading" yang berpindah; permintaan ganda tidak memulai dua alur.
    const updated = await tx
      .update(recordings)
      .set({
        status: "queued",
        progress: "Menunggu giliran",
        error: null,
        ...(parsed.data.durationMs ? { durationMs: parsed.data.durationMs } : {}),
      })
      .where(and(eq(recordings.id, id), eq(recordings.status, "uploading")))
      .returning({ id: recordings.id });
    return updated.length === 1 ? ("started" as const) : ("not-uploading" as const);
  });

  if (outcome === "empty") return jsonError(409, "Belum ada audio yang terunggah.");
  if (outcome === "not-uploading") return jsonError(409, "Rekaman ini sudah diproses atau tidak ditemukan.");
  await startPipeline(id, user.id);
  return Response.json({ status: "queued" }, { status: 202 });
}
