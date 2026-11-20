import { neon } from "@neondatabase/serverless";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import type { RecordingMap } from "@/lib/concepts/merge";
import { CONFIRM_BATCH, mergeBrainConcepts, pruneOrphanConcepts, type MergeDeps } from "@/lib/concepts/store";
import { withUser } from "@/lib/db/client";
import { brainRecordings, brains, conceptRecordings, concepts, EMBEDDING_DIMENSIONS, recordings, relations } from "@/lib/db/schema";

/**
 * Penggabungan konsep per brain (docs/PLAN.md bagian 8 tahap 5; Fase 2) terhadap Neon sungguhan, dengan
 * embedding buatan supaya kemiripannya pasti. Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `cpt-${Date.now()}`;
const nia = { id: `${run}-nia`, name: "Nia" };
const oki = { id: `${run}-oki`, name: "Oki" };

/** Vektor satuan pada sumbu `axis`, dengan campuran `mix` dari sumbu lain supaya kemiripannya bisa diatur. */
function vec(axis: number, mix?: { axis: number; cos: number }): number[] {
  const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  if (!mix) {
    v[axis] = 1;
    return v;
  }
  v[mix.axis] = mix.cos;
  v[axis] = Math.sqrt(1 - mix.cos * mix.cos);
  return v;
}

const VECTORS: Record<string, number[]> = {
  "Dana desa": vec(1),
  "Anggaran desa": vec(2, { axis: 1, cos: 0.97 }), // hampir sama: langsung disatukan
  Jalan: vec(3),
  "Perbaikan jalan": vec(4, { axis: 3, cos: 0.86 }), // ragu: AI ditanya
  Gotong: vec(5),
  Pupuk: vec(10),
  "Pupuk organik": vec(11, { axis: 10, cos: 0.97 }), // hampir sama dengan Pupuk
};
/** Banyak konsep yang sama-sama "ragu" terhadap Pupuk, untuk menguji konfirmasi per kelompok. */
const VARIANTS = Array.from({ length: CONFIRM_BATCH + 5 }, (_, i) => `Varian ${i + 1}`);
for (const [i, name] of VARIANTS.entries()) VECTORS[name] = vec(100 + i, { axis: 10, cos: 0.86 });

function deps(answer: boolean, calls: { embedded: string[]; confirmed: number; groups?: number[] }): MergeDeps {
  return {
    async embed(texts) {
      calls.embedded.push(...texts);
      return texts.map((t) => {
        const name = Object.keys(VECTORS).find((n) => t === n || t.startsWith(`${n}:`));
        if (!name) throw new Error(`vektor uji tidak ada untuk ${t}`);
        return VECTORS[name];
      });
    },
    async confirm(pairs) {
      calls.confirmed += pairs.length;
      calls.groups?.push(pairs.length);
      return pairs.map(() => answer);
    },
  };
}

describe.skipIf(!url)("Penggabungan konsep per brain", { timeout: 120_000 }, () => {
  let brainId = "";
  let okiBrain = "";
  const rec: string[] = [];

  beforeAll(async () => {
    await ensureAccount(url, nia);
    okiBrain = (await ensureAccount(url, oki)).mainBrain.id;
    brainId = await withUser(url, nia.id, async (tx) => {
      const [b] = await tx.insert(brains).values({ type: "private", ownerId: nia.id, name: "Desa" }).returning({ id: brains.id });
      for (const title of ["Rapat 1", "Rapat 2", "Rapat 3"]) {
        const [r] = await tx.insert(recordings).values({ ownerId: nia.id, title, source: "uploaded" }).returning({ id: recordings.id });
        await tx.insert(brainRecordings).values({ brainId: b.id, recordingId: r.id, addedBy: nia.id });
        rec.push(r.id);
      }
      return b.id;
    });
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${nia.id}, ${oki.id})`;
  });

  const maps = (): RecordingMap[] => [
    {
      recordingId: rec[0],
      konsep: [
        { nama: "Dana desa", definisi: "Anggaran dari pusat" },
        { nama: "Jalan", definisi: "" },
      ],
      hubungan: [{ dari: "Jalan", ke: "Dana desa", label: "dibiayai" }],
    },
    {
      recordingId: rec[1],
      konsep: [
        { nama: "Anggaran desa", definisi: "" },
        { nama: "jalan", definisi: "Jalan dusun" },
      ],
      hubungan: [{ dari: "Jalan", ke: "Anggaran desa", label: "Dibiayai" }],
    },
  ];

  it("menyatukan konsep yang sama walau namanya berbeda, dan menghitung dukungan hubungan", async () => {
    const calls = { embedded: [] as string[], confirmed: 0 };
    const result = await mergeBrainConcepts(url, nia.id, brainId, maps(), deps(true, calls));
    expect(result).toMatchObject({ concepts: 2, merged: 1, created: 2 });
    const rows = await withUser(url, nia.id, (tx) => tx.select().from(concepts).where(eq(concepts.brainId, brainId)));
    const dana = rows.find((r) => r.name === "Dana desa");
    expect(dana?.aliases).toEqual(["Anggaran desa"]);
    const rels = await withUser(url, nia.id, (tx) => tx.select().from(relations).where(eq(relations.brainId, brainId)));
    expect(rels).toHaveLength(1);
    expect(rels[0].support).toBe(2);
  });

  it("rekaman baru hanya memberi embedding untuk konsep yang belum dikenal; yang ragu ditanyakan ke AI", async () => {
    const calls = { embedded: [] as string[], confirmed: 0 };
    const withThird = [
      ...maps(),
      {
        recordingId: rec[2],
        konsep: [
          { nama: "Perbaikan jalan", definisi: "" },
          { nama: "Dana Desa", definisi: "" },
        ],
        hubungan: [{ dari: "Perbaikan jalan", ke: "Dana desa", label: "memakai" }],
      },
    ];
    const result = await mergeBrainConcepts(url, nia.id, brainId, withThird, deps(false, calls));
    expect(calls.embedded).toEqual(["Perbaikan jalan"]);
    expect(calls.confirmed).toBe(1);
    expect(result).toMatchObject({ concepts: 3, created: 1, relations: 2 });
  });

  it("konsep yang tidak lagi disebut rekaman mana pun dihapus", async () => {
    const calls = { embedded: [] as string[], confirmed: 0 };
    const result = await mergeBrainConcepts(url, nia.id, brainId, maps(), deps(true, calls));
    expect(calls.embedded).toEqual([]);
    expect(result.concepts).toBe(2);
  });

  it("menghapus rekaman ikut menghapus konsep yang hanya berasal dari rekaman itu", async () => {
    const only = await withUser(url, nia.id, async (tx) => {
      const [r] = await tx.insert(recordings).values({ ownerId: nia.id, title: "Sekali", source: "uploaded" }).returning({ id: recordings.id });
      await tx.insert(brainRecordings).values({ brainId, recordingId: r.id, addedBy: nia.id });
      return r.id;
    });
    const calls = { embedded: [] as string[], confirmed: 0 };
    await mergeBrainConcepts(
      url,
      nia.id,
      brainId,
      [...maps(), { recordingId: only, konsep: [{ nama: "Gotong", definisi: "" }], hubungan: [] }],
      deps(true, calls),
    );
    await withUser(url, nia.id, async (tx) => {
      await tx.delete(recordings).where(eq(recordings.id, only));
      await pruneOrphanConcepts(tx);
    });
    const names = (await withUser(url, nia.id, (tx) => tx.select().from(concepts).where(eq(concepts.brainId, brainId)))).map((c) => c.name);
    expect(names).not.toContain("Gotong");
    expect(names).toContain("Dana desa");
  });

  it("orang lain tidak melihat konsep dan tidak bisa menautkan hubungan ke konsep milik pemilik", async () => {
    const seen = await withUser(url, oki.id, (tx) => tx.select().from(concepts).where(eq(concepts.brainId, brainId)));
    expect(seen).toEqual([]);
    const [nia1] = await withUser(url, nia.id, (tx) => tx.select({ id: concepts.id }).from(concepts).where(eq(concepts.brainId, brainId)));
    const forged = await withUser(url, oki.id, (tx) =>
      tx.insert(relations).values({ brainId: okiBrain, fromConcept: nia1.id, toConcept: nia1.id, label: "curi" }),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    const message = [forged, (forged as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ");
    expect(message).toMatch(/row-level security/);
  });

  it("orang lain tidak melihat keterkaitan konsep-rekaman dan tidak bisa memalsukannya", async () => {
    const niaConcepts = (await withUser(url, nia.id, (tx) => tx.select({ id: concepts.id }).from(concepts).where(eq(concepts.brainId, brainId)))).map(
      (c) => c.id,
    );
    const own = await withUser(url, nia.id, (tx) => tx.select().from(conceptRecordings).where(inArray(conceptRecordings.conceptId, niaConcepts)));
    expect(own.length).toBeGreaterThan(0);
    const seen = await withUser(url, oki.id, (tx) => tx.select().from(conceptRecordings).where(inArray(conceptRecordings.conceptId, niaConcepts)));
    expect(seen).toEqual([]);
    const { okiConcept, okiRec } = await withUser(url, oki.id, async (tx) => {
      const [c] = await tx.insert(concepts).values({ brainId: okiBrain, name: "Milik Oki" }).returning({ id: concepts.id });
      const [r] = await tx.insert(recordings).values({ ownerId: oki.id, title: "Rekaman Oki", source: "uploaded" }).returning({ id: recordings.id });
      return { okiConcept: c.id, okiRec: r.id };
    });
    const attempt = (conceptId: string, recordingId: string) =>
      withUser(url, oki.id, (tx) => tx.insert(conceptRecordings).values({ conceptId, recordingId })).then(
        () => null,
        (e: unknown) => [e, (e as Error | null)?.cause].map((x) => (x instanceof Error ? x.message : "")).join(" | "),
      );
    // Konsep milik orang lain ke rekaman sendiri, dan konsep sendiri ke rekaman orang lain: keduanya ditolak.
    expect(await attempt(niaConcepts[0], okiRec)).toMatch(/row-level security/);
    expect(await attempt(okiConcept, rec[0])).toMatch(/row-level security/);
  });

  it("konsep terdekat dicari di brain ini saja walau brain lain punya banyak konsep yang lebih mirip", async () => {
    const { tani, lain, recTani } = await withUser(url, nia.id, async (tx) => {
      const [t] = await tx.insert(brains).values({ type: "private", ownerId: nia.id, name: "Tani" }).returning({ id: brains.id });
      const [l] = await tx.insert(brains).values({ type: "private", ownerId: nia.id, name: "Lain" }).returning({ id: brains.id });
      const [r] = await tx.insert(recordings).values({ ownerId: nia.id, title: "Rapat tani", source: "uploaded" }).returning({ id: recordings.id });
      await tx.insert(brainRecordings).values({ brainId: t.id, recordingId: r.id, addedBy: nia.id });
      return { tani: t.id, lain: l.id, recTani: r.id };
    });
    // Brain lain berisi 60 konsep yang persis sama dengan "Pupuk organik": cukup untuk memenuhi kandidat indeks HNSW.
    const literal = `[${VECTORS["Pupuk organik"].join(",")}]`;
    await withUser(url, nia.id, (tx) =>
      tx.execute(sql`
        insert into concepts (brain_id, name, embedding)
        select ${lain}, 'Pengalih ' || g, ${literal}::vector from generate_series(1, 60) g`),
    );
    const first = await mergeBrainConcepts(url, nia.id, tani, [{ recordingId: recTani, konsep: [{ nama: "Pupuk", definisi: "" }], hubungan: [] }], deps(true, { embedded: [], confirmed: 0 }));
    expect(first.created).toBe(1);
    const second = await mergeBrainConcepts(
      url,
      nia.id,
      tani,
      [{ recordingId: recTani, konsep: [{ nama: "Pupuk", definisi: "" }, { nama: "Pupuk organik", definisi: "" }], hubungan: [] }],
      deps(true, { embedded: [], confirmed: 0 }),
    );
    expect(second).toMatchObject({ merged: 1, created: 0, concepts: 1 });

    // Banyak pasangan ragu dikonfirmasi per kelompok, tidak dalam satu panggilan besar.
    const calls = { embedded: [] as string[], confirmed: 0, groups: [] as number[] };
    const third = await mergeBrainConcepts(
      url,
      nia.id,
      tani,
      [{ recordingId: recTani, konsep: [{ nama: "Pupuk", definisi: "" }, ...VARIANTS.map((nama) => ({ nama, definisi: "" }))], hubungan: [] }],
      deps(false, calls),
    );
    expect(calls.groups.sort((a, b) => b - a)).toEqual([CONFIRM_BATCH, 5]);
    expect(third).toMatchObject({ created: VARIANTS.length, confirmed: 0, concepts: VARIANTS.length + 1 });
  });
});
