import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { brainRecordings, brains, recordings, summaryJobs } from "@/lib/db/schema";
import { loadBrainFocus, updateSummaryJob } from "@/lib/pipeline/brain-recording";

/**
 * Summary rekaman versi brain (tahap 6 per brain; Fase 2 potongan keenam) terhadap Neon sungguhan.
 * Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `ver-${Date.now()}`;
const ani = { id: `${run}-ani`, name: "Ani" };
const bayu = { id: `${run}-bayu`, name: "Bayu" };

const message = (error: unknown) =>
  [error, (error as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ");

describe.skipIf(!url)("Summary rekaman versi brain", { timeout: 60_000 }, () => {
  let aniMain = "";
  let privateId = "";
  let otherPrivate = "";
  let recordingId = "";

  beforeAll(async () => {
    aniMain = (await ensureAccount(url, ani)).mainBrain.id;
    await ensureAccount(url, bayu);
    ({ privateId, otherPrivate, recordingId } = await withUser(url, ani.id, async (tx) => {
      const [p] = await tx.insert(brains).values({ type: "private", ownerId: ani.id, name: "Riset", topic: "Jalan" }).returning({ id: brains.id });
      const [o] = await tx.insert(brains).values({ type: "private", ownerId: ani.id, name: "Lain" }).returning({ id: brains.id });
      const [r] = await tx.insert(recordings).values({ ownerId: ani.id, title: "Rapat", source: "uploaded" }).returning({ id: recordings.id });
      await tx.insert(brainRecordings).values([
        { brainId: aniMain, recordingId: r.id, addedBy: ani.id },
        { brainId: p.id, recordingId: r.id, addedBy: ani.id },
      ]);
      return { privateId: p.id, otherPrivate: o.id, recordingId: r.id };
    }));
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${ani.id}, ${bayu.id})`;
  });

  it("brain tujuan hanya Private Brain milik pemilik yang memuat rekaman itu", async () => {
    expect(await loadBrainFocus(url, ani.id, privateId, recordingId)).toEqual({
      focus: { name: "Riset", topic: "Jalan", description: null },
      type: "private",
      contextSummary: null,
    });
    expect(await loadBrainFocus(url, ani.id, aniMain, recordingId)).toBeNull();
    expect(await loadBrainFocus(url, ani.id, otherPrivate, recordingId)).toBeNull();
    expect(await loadBrainFocus(url, bayu.id, privateId, recordingId)).toBeNull();
  });

  it("pemilik mencatat status penyusunan; orang lain tidak melihat dan tidak bisa menulisnya", async () => {
    await withUser(url, ani.id, (tx) => tx.insert(summaryJobs).values({ recordingId, brainId: privateId }));
    await updateSummaryJob(url, ani.id, recordingId, privateId, { status: "failed", error: "uji" });
    const [own] = await withUser(url, ani.id, (tx) => tx.select().from(summaryJobs).where(eq(summaryJobs.brainId, privateId)));
    expect(own.status).toBe("failed");
    const seen = await withUser(url, bayu.id, (tx) => tx.select().from(summaryJobs).where(eq(summaryJobs.brainId, privateId)));
    expect(seen).toEqual([]);
    const forged = await withUser(url, bayu.id, (tx) => tx.insert(summaryJobs).values({ recordingId, brainId: otherPrivate })).then(
      () => null,
      (e: unknown) => e,
    );
    expect(message(forged)).toMatch(/row-level security/);
  });

  it("status penyusunan ikut terhapus bersama brain", async () => {
    await withUser(url, ani.id, (tx) => tx.delete(brains).where(eq(brains.id, privateId)));
    const sql = neon(url);
    const [left] = await sql`select count(*) as n from summary_jobs where brain_id = ${privateId}`;
    expect(Number(left.n)).toBe(0);
  });
});
