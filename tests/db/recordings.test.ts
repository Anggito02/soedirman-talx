import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import {
  brainRecordings,
  extractions,
  recaps,
  recordingChunks,
  recordingSpeakers,
  recordings,
  summaries,
  transcriptSegments,
  usageLog,
} from "@/lib/db/schema";

/**
 * Hak akses tabel rekaman Fase 1 (docs/PLAN.md bagian 6, aturan 1 dan 4) terhadap Neon sungguhan.
 * Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `rec-${Date.now()}`;
const gita = { id: `${run}-gita`, name: "Gita" };
const hadi = { id: `${run}-hadi`, name: "Hadi" };

function fullMessage(error: unknown): string {
  const parts: string[] = [];
  for (let e = error; e instanceof Error; e = e.cause) parts.push(e.message);
  return parts.join(" | ");
}

describe.skipIf(!url)("Row Level Security tabel rekaman", () => {
  let recordingId = "";
  let gitaBrain = "";
  let hadiBrain = "";

  beforeAll(async () => {
    gitaBrain = (await ensureAccount(url, gita)).mainBrain.id;
    hadiBrain = (await ensureAccount(url, hadi)).mainBrain.id;
    recordingId = await withUser(url, gita.id, async (tx) => {
      const [rec] = await tx
        .insert(recordings)
        .values({ ownerId: gita.id, title: "Rapat dusun", source: "uploaded", sessionType: "meeting" })
        .returning();
      await tx.insert(recordingChunks).values({
        recordingId: rec.id,
        seq: 0,
        r2Key: `uji/${rec.id}/0`,
        mimeType: "audio/webm",
        sizeBytes: 1000,
        startMs: 0,
      });
      await tx.insert(transcriptSegments).values({
        recordingId: rec.id,
        seq: 0,
        chunkSeq: 0,
        startMs: 0,
        endMs: 4000,
        text: "Selamat malam, Bapak Ibu.",
      });
      await tx.insert(extractions).values({
        recordingId: rec.id,
        partSeq: 0,
        title: "Pembukaan",
        startMs: 0,
        endMs: 4000,
        data: { keyPoints: [] },
        model: "uji",
      });
      await tx.insert(summaries).values({ recordingId: rec.id, brainId: gitaBrain, layers: { inti: "uji" }, model: "uji" });
      await tx.insert(brainRecordings).values({ brainId: gitaBrain, recordingId: rec.id, addedBy: gita.id });
      await tx.insert(usageLog).values({ ownerId: gita.id, recordingId: rec.id, stage: "uji", model: "uji" });
      await tx.insert(recordingSpeakers).values({ recordingId: rec.id, speaker: 0, name: "Pak Kades" });
      await tx.insert(recaps).values({ recordingId: rec.id, status: "processing" });
      return rec.id;
    });
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${gita.id}, ${hadi.id})`;
  });

  it("semua tabel baru mengaktifkan Row Level Security dan bisa diakses app_user", async () => {
    const sql = neon(url);
    const rows = await sql`
      select c.relname, c.relrowsecurity, has_table_privilege('app_user', c.oid, 'SELECT') as can_select
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = any(${[
        "recordings",
        "recording_chunks",
        "brain_recordings",
        "transcript_segments",
        "extractions",
        "summaries",
        "usage_log",
        "recording_speakers",
        "recaps",
      ]})`;
    expect(rows).toHaveLength(9);
    for (const row of rows) expect(row, String(row.relname)).toMatchObject({ relrowsecurity: true, can_select: true });
  });

  it("pemilik melihat rekaman dan semua turunannya", async () => {
    const seen = await withUser(url, gita.id, async (tx) => ({
      recordings: (await tx.select().from(recordings)).length,
      chunks: (await tx.select().from(recordingChunks)).length,
      segments: (await tx.select().from(transcriptSegments)).length,
      extractions: (await tx.select().from(extractions)).length,
      summaries: (await tx.select().from(summaries)).length,
      links: (await tx.select().from(brainRecordings)).length,
      usage: (await tx.select().from(usageLog)).length,
      speakers: (await tx.select().from(recordingSpeakers)).length,
      recaps: (await tx.select().from(recaps)).length,
    }));
    expect(seen).toEqual({ recordings: 1, chunks: 1, segments: 1, extractions: 1, summaries: 1, links: 1, usage: 1, speakers: 1, recaps: 1 });
  });

  it("pengguna lain tidak melihat apa pun dari rekaman itu", async () => {
    const seen = await withUser(url, hadi.id, async (tx) => ({
      recordings: (await tx.select().from(recordings)).length,
      chunks: (await tx.select().from(recordingChunks)).length,
      segments: (await tx.select().from(transcriptSegments)).length,
      extractions: (await tx.select().from(extractions)).length,
      summaries: (await tx.select().from(summaries)).length,
      links: (await tx.select().from(brainRecordings)).length,
      usage: (await tx.select().from(usageLog)).length,
      speakers: (await tx.select().from(recordingSpeakers)).length,
      recaps: (await tx.select().from(recaps)).length,
    }));
    expect(seen).toEqual({ recordings: 0, chunks: 0, segments: 0, extractions: 0, summaries: 0, links: 0, usage: 0, speakers: 0, recaps: 0 });
  });

  it("pengguna lain tidak bisa menambah potongan atau transkrip ke rekaman orang lain", async () => {
    for (const write of [
      () =>
        withUser(url, hadi.id, (tx) =>
          tx.insert(recordingChunks).values({
            recordingId,
            seq: 9,
            r2Key: "susupan",
            mimeType: "audio/webm",
            sizeBytes: 1,
            startMs: 0,
          }),
        ),
      () =>
        withUser(url, hadi.id, (tx) =>
          tx.insert(transcriptSegments).values({ recordingId, seq: 9, chunkSeq: 0, startMs: 0, endMs: 1, text: "palsu" }),
        ),
    ]) {
      const error = await write().then(
        () => null,
        (e: unknown) => e,
      );
      expect(fullMessage(error)).toMatch(/row-level security/);
    }
  });

  it("pengguna lain tidak bisa mengubah atau menghapus rekaman orang lain", async () => {
    await withUser(url, hadi.id, async (tx) => {
      await tx.update(recordings).set({ title: "Diretas" }).where(eq(recordings.id, recordingId));
      await tx.delete(recordings).where(eq(recordings.id, recordingId));
    });
    const [rec] = await withUser(url, gita.id, (tx) => tx.select().from(recordings).where(eq(recordings.id, recordingId)));
    expect(rec.title).toBe("Rapat dusun");
  });

  it("rekaman hanya bisa ditaruh ke brain milik sendiri, dan hanya oleh pemilik rekaman", async () => {
    // Gita menaruh rekamannya ke brain milik Hadi.
    const intoOthersBrain = await withUser(url, gita.id, (tx) =>
      tx.insert(brainRecordings).values({ brainId: hadiBrain, recordingId, addedBy: gita.id }),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    expect(fullMessage(intoOthersBrain)).toMatch(/row-level security/);
    // Hadi menaruh rekaman Gita ke brain miliknya.
    const othersRecording = await withUser(url, hadi.id, (tx) =>
      tx.insert(brainRecordings).values({ brainId: hadiBrain, recordingId, addedBy: hadi.id }),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    expect(fullMessage(othersRecording)).toMatch(/row-level security/);
  });

  it("menghapus rekaman menghapus semua turunannya", async () => {
    await withUser(url, gita.id, (tx) => tx.delete(recordings).where(eq(recordings.id, recordingId)));
    const sql = neon(url);
    const [left] = await sql`
      select (select count(*) from recording_chunks where recording_id = ${recordingId})
           + (select count(*) from transcript_segments where recording_id = ${recordingId})
           + (select count(*) from extractions where recording_id = ${recordingId})
           + (select count(*) from summaries where recording_id = ${recordingId})
           + (select count(*) from brain_recordings where recording_id = ${recordingId})
           + (select count(*) from recording_speakers where recording_id = ${recordingId})
           + (select count(*) from recaps where recording_id = ${recordingId}) as total`;
    expect(Number(left.total)).toBe(0);
  });
});
