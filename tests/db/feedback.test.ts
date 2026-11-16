import { neon } from "@neondatabase/serverless";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { brains, feedback, recordings } from "@/lib/db/schema";

/**
 * Umpan balik summary dan preferensi summary (docs/PLAN.md bagian 5 dan 6; Fase 2) terhadap Neon sungguhan.
 * Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `fdb-${Date.now()}`;
const lia = { id: `${run}-lia`, name: "Lia" };
const rudi = { id: `${run}-rudi`, name: "Rudi" };

const message = (error: unknown) =>
  [error, (error as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ");

describe.skipIf(!url)("Umpan balik dan preferensi summary", () => {
  let liaMain = "";
  let rudiMain = "";
  let recordingId = "";

  beforeAll(async () => {
    liaMain = (await ensureAccount(url, lia)).mainBrain.id;
    rudiMain = (await ensureAccount(url, rudi)).mainBrain.id;
    recordingId = await withUser(url, lia.id, async (tx) => {
      const [rec] = await tx
        .insert(recordings)
        .values({ ownerId: lia.id, title: "Rapat", source: "uploaded" })
        .returning({ id: recordings.id });
      return rec.id;
    });
  });

  afterAll(async () => {
    const sqlClient = neon(url);
    await sqlClient`delete from profiles where id in (${lia.id}, ${rudi.id})`;
  });

  it("pemilik menilai summary rekaman, dan menilai lagi menggantikan yang lama", async () => {
    const save = (rating: number, note: string | null) =>
      withUser(url, lia.id, (tx) =>
        tx
          .insert(feedback)
          .values({ ownerId: lia.id, recordingId, rating, note })
          .onConflictDoUpdate({
            target: [feedback.ownerId, feedback.recordingId],
            targetWhere: sql`recording_id is not null`,
            set: { rating, note },
          }),
      );
    await save(-1, "Kurang angka");
    await save(1, null);
    const rows = await withUser(url, lia.id, (tx) => tx.select().from(feedback).where(eq(feedback.recordingId, recordingId)));
    expect(rows).toHaveLength(1);
    expect(rows[0].rating).toBe(1);
    expect(rows[0].note).toBeNull();
  });

  it("orang lain tidak melihat penilaian dan tidak bisa menilai rekaman milik pemilik", async () => {
    const seen = await withUser(url, rudi.id, (tx) => tx.select().from(feedback).where(eq(feedback.recordingId, recordingId)));
    expect(seen).toEqual([]);
    const forged = await withUser(url, rudi.id, (tx) => tx.insert(feedback).values({ ownerId: rudi.id, recordingId, rating: 1 })).then(
      () => null,
      (e: unknown) => e,
    );
    expect(message(forged)).toMatch(/row-level security/);
    const asOwner = await withUser(url, rudi.id, (tx) => tx.insert(feedback).values({ ownerId: lia.id, brainId: liaMain, rating: 1 })).then(
      () => null,
      (e: unknown) => e,
    );
    expect(message(asOwner)).toMatch(/row-level security/);
  });

  it("nilai di luar 1 dan -1, serta dua sasaran sekaligus, ditolak", async () => {
    const badRating = await withUser(url, lia.id, (tx) => tx.insert(feedback).values({ ownerId: lia.id, brainId: liaMain, rating: 5 })).then(
      () => null,
      (e: unknown) => e,
    );
    expect(message(badRating)).toMatch(/feedback_rating_valid/);
    const twoTargets = await withUser(url, lia.id, (tx) =>
      tx.insert(feedback).values({ ownerId: lia.id, brainId: liaMain, recordingId, rating: 1 }),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    expect(message(twoTargets)).toMatch(/feedback_one_target/);
  });

  it("preferensi summary tersimpan di Main Brain dan tidak bisa diubah orang lain", async () => {
    await withUser(url, lia.id, (tx) =>
      tx.update(brains).set({ summaryPrefs: { detail: "rinci", fokus: "anggaran" } }).where(eq(brains.id, liaMain)),
    );
    const [own] = await withUser(url, lia.id, (tx) => tx.select().from(brains).where(eq(brains.id, liaMain)));
    expect(own.summaryPrefs).toEqual({ detail: "rinci", fokus: "anggaran" });
    await withUser(url, rudi.id, (tx) =>
      tx.update(brains).set({ summaryPrefs: { detail: "ringkas", fokus: "diretas" } }).where(eq(brains.id, liaMain)),
    );
    const [still] = await withUser(url, lia.id, (tx) => tx.select().from(brains).where(and(eq(brains.id, liaMain))));
    expect(still.summaryPrefs).toEqual({ detail: "rinci", fokus: "anggaran" });
    const [rudiBrain] = await withUser(url, rudi.id, (tx) => tx.select().from(brains).where(eq(brains.id, rudiMain)));
    expect(rudiBrain.summaryPrefs).toBeNull();
  });

  it("penilaian ikut terhapus bersama rekamannya", async () => {
    await withUser(url, lia.id, (tx) => tx.delete(recordings).where(eq(recordings.id, recordingId)));
    const sqlClient = neon(url);
    const [left] = await sqlClient`select count(*) as n from feedback where recording_id = ${recordingId}`;
    expect(Number(left.n)).toBe(0);
  });
});
