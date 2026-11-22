import { neon } from "@neondatabase/serverless";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { hashInviteToken, newInviteToken } from "@/lib/brains/invites";
import { toVectorLiteral } from "@/lib/concepts/merge";
import { decideSuggestion, listSuggestions } from "@/lib/connections/store";
import { suggestConnections, type SuggestDeps } from "@/lib/connections/suggest";
import { withUser } from "@/lib/db/client";
import { brainInvites, brainRecordings, brains, concepts, EMBEDDING_DIMENSIONS, extractions, linkSuggestions, recordingEmbeddings, recordings } from "@/lib/db/schema";

/**
 * Saran koneksi (docs/PLAN.md bagian 11, aturan 6; Fase 3 potongan kedua) terhadap Neon sungguhan, dengan embedding
 * buatan supaya kemiripannya pasti. Eka punya rekaman tentang pupuk; Fajar (orang luar) punya brain yang persis sama
 * isinya; Gina punya dua Collective Brain, Eka editor di satu dan viewer di lainnya. Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `con-${Date.now()}`;
const eka = { id: `${run}-eka`, name: "Eka" };
const fajar = { id: `${run}-fajar`, name: "Fajar" };
const gina = { id: `${run}-gina`, name: "Gina" };

function vec(axis: number): number[] {
  const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  v[axis] = 1;
  return v;
}
const PUPUK = vec(10);
const LAIN = vec(50);

const part = (judul: string, poin: string) => ({
  judul,
  poinKunci: [{ teks: poin, sumber: [0] }],
  konsep: [],
  hubungan: [],
  kutipan: [],
  tindakLanjut: [],
});

function deps(calls: { embedded: string[]; judged: string[][] }): SuggestDeps {
  return {
    embedModel: "uji",
    async embed(texts) {
      calls.embedded.push(...texts);
      return texts.map((t) => (t.toLowerCase().includes("pupuk") ? PUPUK : LAIN));
    },
    async judge({ candidates }) {
      calls.judged.push(candidates.map((c) => c.name));
      return { saran: candidates.map((_, i) => ({ nomor: i + 1, terkait: true, topik: "pupuk organik", alasan: "Sama-sama membahas pupuk." })) };
    },
  };
}

describe.skipIf(!url)("Saran koneksi", { timeout: 120_000 }, () => {
  let rec = "";
  let similarPrivate = "";
  let otherPrivate = "";
  let editorBrain = "";
  let viewerBrain = "";
  let fajarBrain = "";
  let ginaRec = "";

  beforeAll(async () => {
    const [, , g] = await Promise.all([ensureAccount(url, eka), ensureAccount(url, fajar), ensureAccount(url, gina)]);
    const editorToken = newInviteToken();
    const viewerToken = newInviteToken();

    ({ editorBrain, viewerBrain, ginaRec } = await withUser(url, gina.id, async (tx) => {
      const [c1] = await tx.insert(brains).values({ type: "collective", ownerId: gina.id, workspaceId: g.workspace.id, name: "Tani Bersama" }).returning({ id: brains.id });
      const [c2] = await tx.insert(brains).values({ type: "collective", ownerId: gina.id, workspaceId: g.workspace.id, name: "Kebun Tim" }).returning({ id: brains.id });
      const [r] = await tx.insert(recordings).values({ ownerId: gina.id, title: "Rapat pupuk", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      await tx.insert(extractions).values({ recordingId: r.id, partSeq: 0, title: "Pupuk", startMs: 0, endMs: 1, data: part("Pupuk kompos", "Membuat pupuk dari sisa dapur."), model: "uji" });
      await tx.insert(brainRecordings).values({ brainId: c1.id, recordingId: r.id, addedBy: gina.id });
      // Konsep di brain tempat Eka hanya viewer: sangat mirip, tetapi tidak boleh disarankan (Eka tidak bisa menaruh rekaman di sana).
      await tx.insert(concepts).values({ brainId: c2.id, name: "Pupuk organik" });
      await tx.execute(sql`update concepts set embedding = ${toVectorLiteral(PUPUK)}::vector where brain_id = ${c2.id}`);
      await tx.insert(brainInvites).values([
        { brainId: c1.id, tokenHash: await hashInviteToken(editorToken), role: "editor", createdBy: gina.id, expiresAt: new Date(Date.now() + 60_000) },
        { brainId: c2.id, tokenHash: await hashInviteToken(viewerToken), role: "viewer", createdBy: gina.id, expiresAt: new Date(Date.now() + 60_000) },
      ]);
      return { editorBrain: c1.id, viewerBrain: c2.id, ginaRec: r.id };
    }));
    await withUser(url, eka.id, async (tx) => {
      await tx.execute(sql`select accept_brain_invite(${editorToken})`);
      await tx.execute(sql`select accept_brain_invite(${viewerToken})`);
    });

    ({ rec, similarPrivate, otherPrivate } = await withUser(url, eka.id, async (tx) => {
      const [p1] = await tx.insert(brains).values({ type: "private", ownerId: eka.id, name: "Kebun Rumah", topic: "Pupuk" }).returning({ id: brains.id });
      const [p2] = await tx.insert(brains).values({ type: "private", ownerId: eka.id, name: "Musik" }).returning({ id: brains.id });
      const [r] = await tx.insert(recordings).values({ ownerId: eka.id, title: "Belajar pupuk", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      const [r2] = await tx.insert(recordings).values({ ownerId: eka.id, title: "Pupuk minggu lalu", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      const [r3] = await tx.insert(recordings).values({ ownerId: eka.id, title: "Latihan gitar", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      await tx.insert(extractions).values([
        { recordingId: r.id, partSeq: 0, title: "Pupuk", startMs: 0, endMs: 1, data: part("Pupuk organik", "Pupuk dari kotoran ternak."), model: "uji" },
        { recordingId: r2.id, partSeq: 0, title: "Pupuk", startMs: 0, endMs: 1, data: part("Takaran pupuk", "Pupuk diberikan dua minggu sekali."), model: "uji" },
        { recordingId: r3.id, partSeq: 0, title: "Gitar", startMs: 0, endMs: 1, data: part("Kunci gitar", "Latihan kunci dasar."), model: "uji" },
      ]);
      await tx.insert(brainRecordings).values([
        { brainId: p1.id, recordingId: r2.id, addedBy: eka.id },
        { brainId: p2.id, recordingId: r3.id, addedBy: eka.id },
      ]);
      return { rec: r.id, similarPrivate: p1.id, otherPrivate: p2.id };
    }));

    fajarBrain = await withUser(url, fajar.id, async (tx) => {
      const [b] = await tx.insert(brains).values({ type: "private", ownerId: fajar.id, name: "Pupuk Fajar" }).returning({ id: brains.id });
      const [r] = await tx.insert(recordings).values({ ownerId: fajar.id, title: "Pupuk organik", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      await tx.insert(brainRecordings).values({ brainId: b.id, recordingId: r.id, addedBy: fajar.id });
      await tx.insert(recordingEmbeddings).values({ recordingId: r.id, embedding: PUPUK, model: "uji" });
      return b.id;
    });
    // Persiapan memakai banyak permintaan ke Neon; batas bawaan 30 detik terlalu ketat saat jaringan lambat.
  }, 120_000);

  afterAll(async () => {
    const db = neon(url);
    await db`delete from profiles where id in (${eka.id}, ${fajar.id}, ${gina.id})`;
  });

  it("aturan 6: hanya brain yang boleh disunting dan mirip yang disarankan, tidak pernah brain orang lain", async () => {
    const calls = { embedded: [] as string[], judged: [] as string[][] };
    const result = await suggestConnections(url, eka.id, rec, deps(calls));
    expect(result.saved).toBe(2);
    const shown = await listSuggestions(url, eka.id, rec);
    expect(shown.map((s) => s.brainId).sort()).toEqual([similarPrivate, editorBrain].sort());
    const judged = calls.judged.flat();
    expect(judged).not.toContain("Pupuk Fajar");
    expect(judged).not.toContain("Kebun Tim");
    expect(judged).not.toContain("Musik");
    expect([fajarBrain, viewerBrain, otherPrivate].some((id) => shown.some((s) => s.brainId === id))).toBe(false);
  });

  it("embedding rekaman anggota brain dihitung oleh editor, dan terbaca sesuai hak rekamannya", async () => {
    const own = await withUser(url, eka.id, (tx) => tx.select().from(recordingEmbeddings).where(eq(recordingEmbeddings.recordingId, ginaRec)));
    expect(own).toHaveLength(1);
    const outsider = await withUser(url, fajar.id, (tx) => tx.select().from(recordingEmbeddings).where(eq(recordingEmbeddings.recordingId, rec)));
    expect(outsider).toEqual([]);
  });

  it("embedding rekaman orang lain tidak bisa ditimpa, dan viewer tidak bisa menambahkannya", async () => {
    // Eka (editor di Tani Bersama) tidak bisa menimpa embedding rekaman Gina yang sudah ada.
    await withUser(url, eka.id, (tx) => tx.update(recordingEmbeddings).set({ model: "diretas" }).where(eq(recordingEmbeddings.recordingId, ginaRec)));
    const [kept] = await withUser(url, gina.id, (tx) => tx.select().from(recordingEmbeddings).where(eq(recordingEmbeddings.recordingId, ginaRec)));
    expect(kept.model).toBe("uji");
    // Rekaman Gina di Kebun Tim (Eka hanya viewer): Eka tidak boleh menambahkan embedding-nya.
    const viewerRec = await withUser(url, gina.id, async (tx) => {
      const [r] = await tx.insert(recordings).values({ ownerId: gina.id, title: "Kebun", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      await tx.insert(brainRecordings).values({ brainId: viewerBrain, recordingId: r.id, addedBy: gina.id });
      return r.id;
    });
    const denied = await withUser(url, eka.id, (tx) => tx.insert(recordingEmbeddings).values({ recordingId: viewerRec, embedding: LAIN, model: "uji" })).then(
      () => "",
      (e: unknown) => [e, (e as Error | null)?.cause].map((x) => (x instanceof Error ? x.message : "")).join(" | "),
    );
    expect(denied).toMatch(/row-level security/);
  });

  it("saran hanya terlihat pemiliknya dan tidak bisa dibuat untuk rekaman orang lain", async () => {
    const seen = await withUser(url, fajar.id, (tx) => tx.select().from(linkSuggestions).where(eq(linkSuggestions.recordingId, rec)));
    expect(seen).toEqual([]);
    const forged = await withUser(url, fajar.id, (tx) =>
      tx.insert(linkSuggestions).values({ ownerId: fajar.id, recordingId: rec, brainId: fajarBrain, score: 1, topic: "x", reason: "x" }),
    ).then(
      () => "",
      (e: unknown) => [e, (e as Error | null)?.cause].map((x) => (x instanceof Error ? x.message : "")).join(" | "),
    );
    expect(forged).toMatch(/row-level security/);
  });

  it("saran yang ditolak atau diterima tidak muncul lagi saat dicari ulang", async () => {
    const [first, second] = await listSuggestions(url, eka.id, rec);
    await decideSuggestion(url, eka.id, first.id, "rejected");
    await decideSuggestion(url, eka.id, second.id, "accepted");
    const calls = { embedded: [] as string[], judged: [] as string[][] };
    await suggestConnections(url, eka.id, rec, deps(calls));
    expect(await listSuggestions(url, eka.id, rec)).toEqual([]);
    // Embedding yang sudah ada tidak dihitung ulang.
    expect(calls.embedded).toEqual([]);
  });
});
