import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import type { RecordingMap } from "@/lib/concepts/merge";
import { mergeBrainConcepts, pruneOrphanConcepts, type MergeDeps } from "@/lib/concepts/store";
import { withUser } from "@/lib/db/client";
import { brains, concepts, EMBEDDING_DIMENSIONS, recordings, relations } from "@/lib/db/schema";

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
};

function deps(answer: boolean, calls: { embedded: string[]; confirmed: number }): MergeDeps {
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
});
