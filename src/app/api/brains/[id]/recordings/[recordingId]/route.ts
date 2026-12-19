import { sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { brainRecordings } from "@/lib/db/schema";
import { requestBrainVersion } from "@/lib/brains/versions";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; recordingId: string }> };

const targetRow = z.object({ type: z.enum(["main", "private", "collective"]), status: z.string() });

/**
 * Memasukkan rekaman ke brain. Aturan 4: hanya pemilik rekaman, ke brain yang boleh ia sunting (miliknya, atau
 * Collective Brain tempat ia `editor`/`owner`). Aman diulang. Untuk Collective Brain, summary versi brain itu
 * langsung disusun bila rekaman sudah selesai diproses (aturan 7: tanpa konteks pribadi).
 */
export async function PUT(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, recordingId } = await params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  const db = databaseUrl();
  let added: Array<{ brainId: string }>;
  try {
    added = await withUser(db, user.id, (tx) =>
      tx
        .insert(brainRecordings)
        .values({ brainId: id, recordingId, addedBy: user.id })
        .onConflictDoNothing()
        .returning({ brainId: brainRecordings.brainId }),
    );
  } catch {
    // Row Level Security menolak brain yang tidak boleh disunting atau rekaman milik orang lain, dan kunci asing
    // menolak yang tidak ada.
    return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  }
  if (added.length > 0) {
    const rows = await readAsUser(
      db,
      user.id,
      (q) => q`select b.type, r.status from brains b, recordings r where b.id = ${id} and r.id = ${recordingId}`,
    );
    const target = targetRow.safeParse(rows[0]);
    if (target.success && target.data.type === "collective" && target.data.status === "done") {
      // Gagal memulai atau jatah harian habis tidak membatalkan keanggotaan; versinya bisa disusun dari halaman rekaman.
      await requestBrainVersion(db, user.id, id, recordingId);
    }
  }
  return new Response(null, { status: 204 });
}

/**
 * Mengeluarkan rekaman dari brain (aturan 5): summary versi brain itu, status penyusunannya, keterkaitan konsepnya,
 * konsep yang hanya berasal darinya, dan summary brain yang memuatnya ikut terhapus. Boleh oleh pemilik rekaman
 * atau pemilik brain. Dari Main Brain hanya oleh pemilik rekaman (docs/PLAN.md bagian 30); summary dasarnya tetap.
 */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, recordingId } = await params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  const rows = await withUser(databaseUrl(), user.id, async (tx) => {
    const result = await tx.execute(sql`select remove_recording_from_brain(${recordingId}, ${id}) as ok`);
    return result.rows;
  });
  const ok = z.object({ ok: z.boolean() }).safeParse(rows[0]);
  if (!ok.success || !ok.data.ok) {
    return jsonError(404, "Rekaman tidak bisa dikeluarkan dari brain ini (kamu bukan pemilik rekaman maupun brain-nya).");
  }
  return new Response(null, { status: 204 });
}
