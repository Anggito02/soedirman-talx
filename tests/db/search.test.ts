import { neon } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { hashInviteToken, newInviteToken } from "@/lib/brains/invites";
import { withUser } from "@/lib/db/client";
import { brainInvites, brainRecordings, brains, concepts, recordings, transcriptSegments } from "@/lib/db/schema";
import { searchBrain } from "@/lib/search/brain-search";
import { HIT_START } from "@/lib/search/query";

/**
 * Pencarian di dalam brain (docs/PLAN.md bagian 14, Fase 3 potongan ketiga) terhadap Neon sungguhan. Hana punya Collective
 * Brain berisi satu rekaman dan Private Brain berisi rekaman lain; Ivan anggota Collective Brain; Joko orang luar.
 * Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `src-${Date.now()}`;
const hana = { id: `${run}-hana`, name: "Hana" };
const ivan = { id: `${run}-ivan`, name: "Ivan" };
const joko = { id: `${run}-joko`, name: "Joko" };

describe.skipIf(!url)("Pencarian di dalam brain", { timeout: 120_000 }, () => {
  let shared = "";
  let privateBrain = "";

  beforeAll(async () => {
    const [h] = await Promise.all([ensureAccount(url, hana), ensureAccount(url, ivan), ensureAccount(url, joko)]);
    const token = newInviteToken();
    ({ shared, privateBrain } = await withUser(url, hana.id, async (tx) => {
      const [c] = await tx.insert(brains).values({ type: "collective", ownerId: hana.id, workspaceId: h.workspace.id, name: "Desa Bersama" }).returning({ id: brains.id });
      const [p] = await tx.insert(brains).values({ type: "private", ownerId: hana.id, name: "Catatan Hana" }).returning({ id: brains.id });
      const [r1] = await tx.insert(recordings).values({ ownerId: hana.id, title: "Rapat anggaran desa", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      const [r2] = await tx.insert(recordings).values({ ownerId: hana.id, title: "Rahasia keluarga", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      await tx.insert(transcriptSegments).values([
        { recordingId: r1.id, seq: 0, chunkSeq: 0, startMs: 0, endMs: 1000, text: "Kita bahas anggaran jalan desa tahun ini." },
        { recordingId: r1.id, seq: 1, chunkSeq: 0, startMs: 61_000, endMs: 62_000, text: "Perbaikan jembatan ditunda.", editedText: "Perbaikan jembatan gantung ditunda." },
        { recordingId: r2.id, seq: 0, chunkSeq: 0, startMs: 0, endMs: 1000, text: "Anggaran keluarga bulan ini." },
      ]);
      await tx.insert(brainRecordings).values([
        { brainId: c.id, recordingId: r1.id, addedBy: hana.id },
        { brainId: p.id, recordingId: r2.id, addedBy: hana.id },
      ]);
      await tx.insert(concepts).values({ brainId: c.id, name: "APBDes", definition: "Anggaran pendapatan dan belanja desa", aliases: ["APB Desa"] });
      await tx.insert(brainInvites).values({ brainId: c.id, tokenHash: await hashInviteToken(token), role: "viewer", createdBy: hana.id, expiresAt: new Date(Date.now() + 60_000) });
      return { shared: c.id, privateBrain: p.id };
    }));
    await withUser(url, ivan.id, (tx) => tx.execute(sql`select accept_brain_invite(${token})`));
    // Persiapan memakai banyak permintaan ke Neon; batas bawaan 30 detik terlalu ketat saat jaringan lambat.
  }, 120_000);

  afterAll(async () => {
    const db = neon(url);
    await db`delete from profiles where id in (${hana.id}, ${ivan.id}, ${joko.id})`;
  });

  it("menemukan transkrip dengan awalan kata, judul, dan konsep, dengan sorotan", async () => {
    const result = await searchBrain(url, hana.id, shared, "angg desa");
    expect(result.segments.map((s) => s.seq)).toEqual([0]);
    expect(result.segments[0].snippet).toContain(HIT_START);
    expect(result.recordings.map((r) => r.title)).toEqual(["Rapat anggaran desa"]);
    expect(result.concepts.map((c) => c.name)).toEqual(["APBDes"]);
  });

  it("mencari di teks yang sudah dikoreksi pemilik", async () => {
    const result = await searchBrain(url, hana.id, shared, "gantung");
    expect(result.segments.map((s) => [s.seq, s.startMs])).toEqual([[1, 61_000]]);
  });

  it("hanya isi brain itu: rekaman di brain lain milik pemilik yang sama tidak ikut", async () => {
    const result = await searchBrain(url, hana.id, shared, "keluarga");
    expect(result.segments).toEqual([]);
    const own = await searchBrain(url, hana.id, privateBrain, "keluarga");
    expect(own.segments).toHaveLength(1);
  });

  it("anggota menemukan isi brain bersama; orang luar dan anggota tidak menemukan Private Brain pemilik", async () => {
    const member = await searchBrain(url, ivan.id, shared, "anggaran");
    expect(member.segments).toHaveLength(1);
    expect(member.concepts).toHaveLength(1);
    expect((await searchBrain(url, ivan.id, privateBrain, "anggaran")).segments).toEqual([]);
    const outsider = await searchBrain(url, joko.id, shared, "anggaran");
    expect(outsider).toMatchObject({ segments: [], concepts: [], recordings: [] });
  });

  it("masukan berisi operator tidak menimbulkan galat", async () => {
    const result = await searchBrain(url, hana.id, shared, "anggaran' | !desa & ( <->");
    expect(result.segments.length).toBeGreaterThan(0);
    expect(await searchBrain(url, hana.id, shared, "!!!")).toMatchObject({ segments: [], concepts: [], recordings: [] });
  });
});
