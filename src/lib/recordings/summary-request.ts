import { and, eq } from "drizzle-orm";
import { readAsUser, withUser } from "@/lib/db/client";
import { profiles, recordings } from "@/lib/db/schema";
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
