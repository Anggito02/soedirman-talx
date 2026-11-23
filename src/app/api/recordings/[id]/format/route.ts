import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { AiProviderError, WorkersAiJsonGenerator, type AiRunner } from "@/lib/ai/workers-ai";
import { readAsUser, withUser } from "@/lib/db/client";
import { recordings } from "@/lib/db/schema";
import { buildKhusus, hasFormat, saveKhusus } from "@/lib/pipeline/format";
import { summarySchema } from "@/lib/pipeline/schemas";
import { loadExtractions, loadJob, loadSegments, logUsage, seqSet } from "@/lib/pipeline/store";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/**
 * Menyusun bagian khusus per jenis sesi untuk rekaman yang diproses sebelum fitur ini ada (docs/PLAN.md bagian 23).
 * Hanya pemilik, hanya sekali (bila belum ada), dari hasil olahan yang tersimpan, tanpa memproses ulang audio.
 * Satu panggilan AI, dijalankan langsung di permintaan ini.
 */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const db = databaseUrl();

  const [rec] = await withUser(db, user.id, (tx) =>
    tx
      .select({ status: recordings.status })
      .from(recordings)
      .where(and(eq(recordings.id, id), eq(recordings.ownerId, user.id))),
  );
  if (!rec) return jsonError(404, "Rekaman tidak ditemukan.");
  if (rec.status !== "done") return jsonError(409, "Rekaman ini belum selesai diproses.");

  const job = await loadJob(db, user.id, id);
  if (!hasFormat(job.sessionType)) return jsonError(409, "Jenis sesi ini tidak punya bagian khusus.");
  const rows = await readAsUser(
    db,
    user.id,
    (sql) => sql`select layers from summaries where recording_id = ${id} and brain_id = ${job.mainBrainId}`,
  );
  const row = z.array(z.object({ layers: z.unknown() })).parse(rows)[0];
  const parsed = row ? summarySchema.safeParse(row.layers) : null;
  if (!parsed?.success) return jsonError(409, "Summary rekaman ini belum ada.");
  if (parsed.data.khusus) return jsonError(409, "Bagian khusus rekaman ini sudah ada.");

  const [extracted, segments] = await Promise.all([loadExtractions(db, user.id, id), loadSegments(db, user.id, id)]);
  if (extracted.length === 0) return jsonError(409, "Rekaman ini belum selesai diproses.");
  try {
    const built = await buildKhusus(new WorkersAiJsonGenerator(env.AI as unknown as AiRunner), {
      sessionType: job.sessionType,
      title: job.title,
      parts: extracted,
      summary: parsed.data,
      validSeqs: seqSet(segments),
    });
    await logUsage(db, user.id, { recordingId: id, stage: "format-jenis", model: built.model, usage: built.usage });
    await saveKhusus(db, user.id, { recordingId: id, brainId: job.mainBrainId }, built.khusus);
    return Response.json({ status: "done" });
  } catch (cause) {
    console.error("bagian khusus gagal disusun", id, cause);
    if (cause instanceof AiProviderError && !cause.retryable) {
      return jsonError(502, "Model menyusun bagian khusus dalam bentuk yang tidak dikenali. Coba lagi.");
    }
    return jsonError(503, "Bagian khusus gagal disusun. Coba lagi beberapa saat lagi.");
  }
}
