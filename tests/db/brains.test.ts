import { neon } from "@neondatabase/serverless";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { dropBrainSummariesFor } from "@/lib/pipeline/brain-store";
import { compactSpeakers } from "@/lib/pipeline/store";
import { brainRecordings, brains, brainSummaries, recordings, recordingSpeakers, summaries, transcriptSegments } from "@/lib/db/schema";

/**
 * Hak akses Private Brain (docs/PLAN.md bagian 6, aturan 2 dan 4; Fase 2) terhadap Neon sungguhan.
 * Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `brn-${Date.now()}`;
const dewi = { id: `${run}-dewi`, name: "Dewi" };
const eko = { id: `${run}-eko`, name: "Eko" };

describe.skipIf(!url)("Private Brain", { timeout: 60_000 }, () => {
  let dewiMain = "";
  let ekoMain = "";
  let privateId = "";
  let recordingId = "";

  beforeAll(async () => {
    dewiMain = (await ensureAccount(url, dewi)).mainBrain.id;
    ekoMain = (await ensureAccount(url, eko)).mainBrain.id;
    privateId = await withUser(url, dewi.id, async (tx) => {
      const [row] = await tx
        .insert(brains)
        .values({ type: "private", ownerId: dewi.id, name: "Riset Desa", topic: "Jalan desa" })
        .returning({ id: brains.id });
      return row.id;
    });
    recordingId = await withUser(url, dewi.id, async (tx) => {
      const [rec] = await tx
        .insert(recordings)
        .values({ ownerId: dewi.id, title: "Rapat dusun", source: "uploaded" })
        .returning({ id: recordings.id });
      await tx.insert(brainRecordings).values({ brainId: dewiMain, recordingId: rec.id, addedBy: dewi.id });
      return rec.id;
    });
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${dewi.id}, ${eko.id})`;
  });

  it("pemilik menaruh dan mengeluarkan rekaman dari Private Brain miliknya", async () => {
    await withUser(url, dewi.id, (tx) =>
      tx.insert(brainRecordings).values({ brainId: privateId, recordingId, addedBy: dewi.id }),
    );
    const inside = await withUser(url, dewi.id, (tx) =>
      tx.select().from(brainRecordings).where(eq(brainRecordings.recordingId, recordingId)),
    );
    expect(inside.map((r) => r.brainId).sort()).toEqual([dewiMain, privateId].sort());

    await withUser(url, dewi.id, (tx) =>
      tx.delete(brainRecordings).where(and(eq(brainRecordings.brainId, privateId), eq(brainRecordings.recordingId, recordingId))),
    );
    const after = await withUser(url, dewi.id, (tx) =>
      tx.select().from(brainRecordings).where(eq(brainRecordings.recordingId, recordingId)),
    );
    expect(after.map((r) => r.brainId)).toEqual([dewiMain]);
  });

  it("orang lain tidak melihat, mengubah, atau menghapus Private Brain", async () => {
    const seen = await withUser(url, eko.id, (tx) => tx.select().from(brains).where(eq(brains.id, privateId)));
    expect(seen).toEqual([]);
    await withUser(url, eko.id, async (tx) => {
      await tx.update(brains).set({ name: "Diretas" }).where(eq(brains.id, privateId));
      await tx.delete(brains).where(eq(brains.id, privateId));
    });
    const [still] = await withUser(url, dewi.id, (tx) => tx.select().from(brains).where(eq(brains.id, privateId)));
    expect(still.name).toBe("Riset Desa");
  });

  it("rekaman tidak bisa ditaruh ke brain orang lain", async () => {
    const error = await withUser(url, dewi.id, (tx) =>
      tx.insert(brainRecordings).values({ brainId: ekoMain, recordingId, addedBy: dewi.id }),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    const message = [error, (error as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ");
    expect(message).toMatch(/row-level security/);
  });

  it("summary brain hanya terlihat dan bisa diubah oleh pemilik brain", async () => {
    await withUser(url, dewi.id, (tx) =>
      tx.insert(brainSummaries).values({ brainId: privateId, status: "done", layers: { inti: "x" }, recordingIds: [recordingId] }),
    );
    const own = await withUser(url, dewi.id, (tx) => tx.select().from(brainSummaries).where(eq(brainSummaries.brainId, privateId)));
    expect(own).toHaveLength(1);
    const others = await withUser(url, eko.id, (tx) => tx.select().from(brainSummaries).where(eq(brainSummaries.brainId, privateId)));
    expect(others).toEqual([]);
    // Eko tidak bisa menulis summary untuk brain Dewi.
    const forged = await withUser(url, eko.id, (tx) =>
      tx.insert(brainSummaries).values({ brainId: dewiMain, status: "done", layers: {}, recordingIds: [] }),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    const message = [forged, (forged as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ");
    expect(message).toMatch(/row-level security/);
  });

  it("summary rekaman tidak bisa menunjuk brain milik orang lain", async () => {
    const error = await withUser(url, dewi.id, (tx) =>
      tx.insert(summaries).values({ recordingId, brainId: ekoMain, layers: {}, model: "uji" }),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    const message = [error, (error as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ");
    expect(message).toMatch(/row-level security/);
    await withUser(url, dewi.id, (tx) =>
      tx.insert(summaries).values({ recordingId, brainId: dewiMain, layers: {}, model: "uji" }),
    );
  });

  it("compactSpeakers memadatkan nomor pembicara dan aman diulang", async () => {
    await withUser(url, dewi.id, (tx) =>
      tx.insert(transcriptSegments).values(
        [0, 1, 100, 205, 205].map((speaker, seq) => ({
          recordingId,
          seq,
          chunkSeq: seq,
          startMs: seq * 1000,
          endMs: seq * 1000 + 900,
          text: `ucapan ${seq}`,
          speaker,
        })),
      ),
    );
    const read = () =>
      withUser(url, dewi.id, async (tx) =>
        (await tx.select().from(transcriptSegments).where(eq(transcriptSegments.recordingId, recordingId)))
          .sort((a, b) => a.seq - b.seq)
          .map((r) => r.speaker),
      );
    await compactSpeakers(url, dewi.id, recordingId);
    expect(await read()).toEqual([0, 1, 2, 3, 3]);
    await compactSpeakers(url, dewi.id, recordingId);
    expect(await read()).toEqual([0, 1, 2, 3, 3]);
  });

  it("compactSpeakers mempertahankan nama bila himpunan pembicara sama, mengosongkannya bila berubah", async () => {
    await withUser(url, dewi.id, (tx) =>
      tx.update(recordingSpeakers).set({ name: "Budi" }).where(and(eq(recordingSpeakers.recordingId, recordingId), eq(recordingSpeakers.speaker, 1))),
    );
    const nameOf = () =>
      withUser(url, dewi.id, async (tx) => {
        const [row] = await tx
          .select()
          .from(recordingSpeakers)
          .where(and(eq(recordingSpeakers.recordingId, recordingId), eq(recordingSpeakers.speaker, 1)));
        return row?.name ?? null;
      });
    await compactSpeakers(url, dewi.id, recordingId);
    expect(await nameOf()).toBe("Budi");
    // Dua segmen terakhir (pembicara 3) hilang: himpunan berubah, nama tidak boleh menempel ke orang lain.
    const sql = neon(url);
    await sql`delete from transcript_segments where recording_id = ${recordingId} and seq >= 3`;
    await compactSpeakers(url, dewi.id, recordingId);
    expect(await nameOf()).toBeNull();
  });

  it("menghapus rekaman membersihkan summary brain yang memuatnya, bukan milik rekaman lain", async () => {
    const otherId = crypto.randomUUID();
    const second = await withUser(url, dewi.id, async (tx) => {
      const [row] = await tx.insert(brains).values({ type: "private", ownerId: dewi.id, name: "Lain" }).returning({ id: brains.id });
      await tx.insert(brainSummaries).values({ brainId: row.id, status: "done", layers: { inti: "lain" }, recordingIds: [otherId] });
      await tx.update(brains).set({ contextSummary: "konteks lain" }).where(eq(brains.id, row.id));
      await tx.update(brains).set({ contextSummary: "konteks rekaman" }).where(eq(brains.id, privateId));
      return row.id;
    });
    await withUser(url, dewi.id, (tx) => dropBrainSummariesFor(tx, recordingId));
    const mine = await withUser(url, dewi.id, (tx) => tx.select().from(brainSummaries).where(eq(brainSummaries.brainId, privateId)));
    expect(mine).toEqual([]);
    const [privateBrain] = await withUser(url, dewi.id, (tx) => tx.select().from(brains).where(eq(brains.id, privateId)));
    expect(privateBrain.contextSummary).toBeNull();
    const kept = await withUser(url, dewi.id, (tx) => tx.select().from(brainSummaries).where(eq(brainSummaries.brainId, second)));
    expect(kept).toHaveLength(1);
    const [secondBrain] = await withUser(url, dewi.id, (tx) => tx.select().from(brains).where(eq(brains.id, second)));
    expect(secondBrain.contextSummary).toBe("konteks lain");
    await withUser(url, dewi.id, (tx) => tx.delete(brains).where(eq(brains.id, second)));
  });

  it("jenis brain tidak bisa diubah, jadi Main Brain tidak bisa disamarkan lalu dihapus", async () => {
    const error = await withUser(url, dewi.id, (tx) =>
      tx.update(brains).set({ type: "private" }).where(eq(brains.id, dewiMain)),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    const message = [error, (error as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ");
    expect(message).toMatch(/Jenis brain tidak bisa diubah/);
    const [main] = await withUser(url, dewi.id, (tx) => tx.select().from(brains).where(eq(brains.id, dewiMain)));
    expect(main.type).toBe("main");
    // Mengubah nama tetap boleh.
    await withUser(url, dewi.id, (tx) => tx.update(brains).set({ name: "Brain Dewi" }).where(eq(brains.id, dewiMain)));
  });

  it("Main Brain tidak bisa dihapus, Private Brain bisa", async () => {
    const mainDeleted = await withUser(url, dewi.id, (tx) =>
      tx.delete(brains).where(eq(brains.id, dewiMain)).returning({ id: brains.id }),
    );
    expect(mainDeleted).toEqual([]);

    const privateDeleted = await withUser(url, dewi.id, (tx) =>
      tx.delete(brains).where(eq(brains.id, privateId)).returning({ id: brains.id }),
    );
    expect(privateDeleted).toHaveLength(1);
    // Summary brain ikut terhapus bersama brain-nya.
    const sql = neon(url);
    const [left] = await sql`select count(*) as n from brain_summaries where brain_id = ${privateId}`;
    expect(Number(left.n)).toBe(0);
    // Rekamannya tetap ada di Main Brain.
    const [rec] = await withUser(url, dewi.id, (tx) => tx.select().from(recordings).where(eq(recordings.id, recordingId)));
    expect(rec.title).toBe("Rapat dusun");
  });
});
