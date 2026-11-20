import { and, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { brainRecordings, brains, summaries, summaryJobs } from "@/lib/db/schema";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; recordingId: string }> };

/** Memasukkan rekaman ke brain (aturan 4: hanya pemilik rekaman, ke brain miliknya). Aman diulang. */
export async function PUT(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, recordingId } = await params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  try {
    await withUser(databaseUrl(), user.id, (tx) =>
      tx.insert(brainRecordings).values({ brainId: id, recordingId, addedBy: user.id }).onConflictDoNothing(),
    );
  } catch {
    // Row Level Security menolak brain atau rekaman milik orang lain, dan kunci asing menolak yang tidak ada.
    return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  }
  return new Response(null, { status: 204 });
}

/**
 * Mengeluarkan rekaman dari brain, beserta summary versi brain itu. Dari Main Brain tidak boleh: setiap rekaman selalu ada di sana,
 * dan summary utamanya tersimpan untuk Main Brain.
 */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, recordingId } = await params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  const result = await withUser(databaseUrl(), user.id, async (tx) => {
    const [brain] = await tx.select({ type: brains.type }).from(brains).where(eq(brains.id, id));
    if (!brain) return "missing" as const;
    if (brain.type === "main") return "main" as const;
    await tx.delete(brainRecordings).where(and(eq(brainRecordings.brainId, id), eq(brainRecordings.recordingId, recordingId)));
    // Summary rekaman versi brain ini ikut dihapus bersama keanggotaannya.
    await tx.delete(summaries).where(and(eq(summaries.brainId, id), eq(summaries.recordingId, recordingId)));
    await tx.delete(summaryJobs).where(and(eq(summaryJobs.brainId, id), eq(summaryJobs.recordingId, recordingId)));
    return "ok" as const;
  });
  if (result === "missing") return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  if (result === "main") return jsonError(409, "Rekaman tidak bisa dikeluarkan dari Main Brain.");
  return new Response(null, { status: 204 });
}
