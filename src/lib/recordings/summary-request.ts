import { and, eq, sql } from "drizzle-orm";
import { readAsUser, withUser } from "@/lib/db/client";
import { profiles, recordings } from "@/lib/db/schema";
import { contextChanged } from "@/lib/pipeline/summary-context";
import type { SessionTypeValue } from "./limits";
import { z } from "zod";

/**
 * Summary lewat tombol (docs/PLAN.md bagian 29). Hanya untuk kode server.
 */

/**
 * Menandai summary diminta dan mengembalikan rekaman ke antrean. Hanya rekaman milik pengguna dengan status
 * "Transkrip siap" yang berpindah, jadi klik ganda atau dua tab tidak memulai dua rantai. Jenis sesi boleh dikoreksi
 * sekaligus, karena summary belum disusun.
 * @returns `true` bila rekaman berpindah ke antrean dan rantai baru perlu dimulai.
 */
export async function requestSummary(
  databaseUrl: string,
  userId: string,
  recordingId: string,
  options: { sessionType?: SessionTypeValue } = {},
): Promise<boolean> {
  const updated = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(recordings)
      .set({
        status: "queued",
        progress: "Menunggu giliran",
        error: null,
        summaryRequestedAt: new Date(),
        ...(options.sessionType ? { sessionType: options.sessionType } : {}),
      })
      .where(and(eq(recordings.id, recordingId), eq(recordings.ownerId, userId), eq(recordings.status, "transcribed")))
      .returning({ id: recordings.id }),
  );
  return updated.length === 1;
}

/**
 * "Susun ulang summary" (docs/PLAN.md bagian 30): hanya untuk rekaman selesai milik pengguna yang summary dasarnya
 * disusun dengan konteks lain dari keanggotaan Main Brain sekarang. Summary lama tetap tampil sampai yang baru
 * tersimpan. Pemeriksaan dan perpindahan status ada dalam satu transaksi, jadi klik ganda tidak memulai dua rantai.
 * @returns `true` bila rekaman berpindah ke antrean dan rantai susun ulang perlu dimulai.
 */
export async function requestResummary(databaseUrl: string, userId: string, recordingId: string): Promise<boolean> {
  return withUser(databaseUrl, userId, async (tx) => {
    const result = await tx.execute(sql`
      select s.quality, exists (select 1 from brain_recordings br where br.brain_id = m.id and br.recording_id = r.id) as in_main
      from recordings r
      join brains m on m.owner_id = r.owner_id and m.type = 'main'
      join summaries s on s.recording_id = r.id and s.brain_id = m.id
      where r.id = ${recordingId} and r.owner_id = ${userId} and r.status = 'done'
      for update of r`);
    const row = z.object({ quality: z.unknown(), in_main: z.boolean() }).safeParse(result.rows[0]);
    if (!row.success || !contextChanged(row.data.quality, row.data.in_main)) return false;
    const updated = await tx
      .update(recordings)
      .set({ status: "queued", progress: "Menunggu giliran", error: null })
      .where(and(eq(recordings.id, recordingId), eq(recordings.status, "done")))
      .returning({ id: recordings.id });
    return updated.length === 1;
  });
}

/** Pengaturan "Buat summary otomatis" milik pengguna; bawaannya mati. */
export async function readAutoSummary(databaseUrl: string, userId: string): Promise<boolean> {
  const rows = await readAsUser(databaseUrl, userId, (sql) => sql`select auto_summary from profiles where id = ${userId}`);
  return z.array(z.object({ auto_summary: z.boolean() })).parse(rows)[0]?.auto_summary ?? false;
}

export async function saveAutoSummary(databaseUrl: string, userId: string, value: boolean): Promise<boolean> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx.update(profiles).set({ autoSummary: value }).where(eq(profiles.id, userId)).returning({ autoSummary: profiles.autoSummary }),
  );
  return row?.autoSummary ?? false;
}
