import { neon } from "@neondatabase/serverless";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { getBrainSummarySources, listBrainRecordings, listBrains, listBrainsPage } from "@/lib/brains/queries";
import { withUser } from "@/lib/db/client";
import { getBrainGraph } from "@/lib/concepts/queries";
import { brainRecordings, brainSummaries, brains, conceptRecordings, concepts, extractions, recordings, relations } from "@/lib/db/schema";
import { loadExtractionsOf } from "@/lib/pipeline/store";
import { getRecordingHeader, listChunks, listExtractions, listRecordings } from "@/lib/recordings/queries";

/**
 * Cari judul dan nomor halaman (docs/PLAN.md bagian 32) terhadap Neon sungguhan. Ayu punya 25 rekaman dan 12 Private
 * Brain; Dodi orang luar. Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `paging-${Date.now()}`;
const ayu = { id: `${run}-ayu`, name: "Ayu" };
const dodi = { id: `${run}-dodi`, name: "Dodi" };

describe.skipIf(!url)("cari judul dan nomor halaman", { timeout: 120_000 }, () => {
  let topic = "";

  beforeAll(async () => {
    await Promise.all([ensureAccount(url, ayu), ensureAccount(url, dodi)]);
    topic = await withUser(url, ayu.id, async (tx) => {
      const titles = Array.from({ length: 25 }, (_, i) => (i < 3 ? `Rapat desa ${i}` : `Kuliah ${i}`));
      titles.push("Diskon 100% _khusus_");
      const recs = await tx
        .insert(recordings)
        .values(titles.map((title) => ({ ownerId: ayu.id, title, source: "uploaded" as const })))
        .returning({ id: recordings.id, title: recordings.title });
      const made = await tx
        .insert(brains)
        .values(Array.from({ length: 11 }, (_, i) => ({ type: "private" as const, ownerId: ayu.id, name: `Topik ${i}` })))
        .returning({ id: brains.id });
      await tx.insert(brainRecordings).values(recs.map((r) => ({ brainId: made[0].id, recordingId: r.id, addedBy: ayu.id })));
      // Summary brain yang merujuk dua rekaman, salah satunya id yang tidak ada di brain.
      const rapat = recs.find((r) => r.title === "Rapat desa 0");
      await tx.insert(brainSummaries).values({ brainId: made[0].id, status: "done", recordingIds: [rapat?.id ?? "", crypto.randomUUID()] });
      return made[0].id;
    });
  }, 120_000);

  afterAll(async () => {
    await neon(url)`delete from profiles where id in (${ayu.id}, ${dodi.id})`;
  });

  it("rekaman: 20 per halaman, total benar, halaman di luar jangkauan kosong", async () => {
    const first = await listRecordings(url, ayu.id, { query: null, page: 1 });
    expect(first).toMatchObject({ total: 26, pageCount: 2 });
    expect(first.items).toHaveLength(20);
    const second = await listRecordings(url, ayu.id, { query: null, page: 2 });
    expect(second.items).toHaveLength(6);
    expect(new Set([...first.items, ...second.items].map((r) => r.id)).size).toBe(26);
    expect((await listRecordings(url, ayu.id, { query: null, page: 9 })).items).toEqual([]);
  });

  it("cari judul: bagian kata, tanpa beda huruf besar, dan % _ dibaca apa adanya", async () => {
    const found = await listRecordings(url, ayu.id, { query: "RAPAT des", page: 1 });
    expect(found.total).toBe(3);
    expect(found.items.every((r) => r.title.startsWith("Rapat desa"))).toBe(true);
    expect((await listRecordings(url, ayu.id, { query: "100% _khusus", page: 1 })).total).toBe(1);
    expect((await listRecordings(url, ayu.id, { query: "100%_", page: 1 })).total).toBe(0);
  });

  it("orang luar tidak melihat rekaman, brain, atau isi brain Ayu", async () => {
    expect((await listRecordings(url, dodi.id, { query: null, page: 1 })).total).toBe(0);
    expect((await listBrainRecordings(url, dodi.id, topic, { query: null, page: 1 })).total).toBe(0);
    const brainsOfDodi = await listBrainsPage(url, dodi.id, 1);
    expect(brainsOfDodi.total).toBe(1);
    expect(brainsOfDodi.items[0].type).toBe("main");
  });

  it("brain: 10 per halaman dengan Main Brain lebih dulu; rekaman di brain bisa dicari", async () => {
    const page1 = await listBrainsPage(url, ayu.id, 1);
    expect(page1).toMatchObject({ total: 12, pageCount: 2 });
    expect(page1.items).toHaveLength(10);
    expect(page1.items[0].type).toBe("main");
    expect((await listBrainsPage(url, ayu.id, 2)).items).toHaveLength(2);
    const inBrain = await listBrainRecordings(url, ayu.id, topic, { query: "kuliah", page: 2 });
    expect(inBrain).toMatchObject({ total: 22, pageCount: 2 });
    expect(inBrain.items).toHaveLength(2);
  });

  it("pilihan brain: Main Brain dulu, lalu brain yang memuat rekaman, dan penanda daftar terpotong (bagian 38)", async () => {
    const plain = await listBrains(url, ayu.id);
    expect(plain.truncated).toBe(false);
    expect(plain.items).toHaveLength(12);
    const [recording] = (await listRecordings(url, ayu.id, { query: null, page: 1 })).items;
    const withRecording = await listBrains(url, ayu.id, { recordingId: recording.id });
    expect(withRecording.items[0].type).toBe("main");
    expect(withRecording.items[1].id).toBe(topic);
    expect((await listBrains(url, dodi.id, { recordingId: recording.id })).items.map((b) => b.type)).toEqual(["main"]);
  });

  it("urutan stabil: semua rekaman dibuat bersamaan, halaman 1 dan 2 tidak tumpang tindih dan tetap sama", async () => {
    const ids = async () =>
      [...(await listRecordings(url, ayu.id, { query: null, page: 1 })).items, ...(await listRecordings(url, ayu.id, { query: null, page: 2 })).items].map((r) => r.id);
    const first = await ids();
    expect(new Set(first).size).toBe(26);
    expect(await ids()).toEqual(first);
  });

  it("summary brain: jumlah rekaman selesai dan judul rujukan tanpa memuat semua rekaman", async () => {
    await neon(url)`update recordings set status = 'done' where owner_id = ${ayu.id} and title like 'Rapat desa %'`;
    const mine = await getBrainSummarySources(url, ayu.id, topic);
    expect(mine.readyCount).toBe(3);
    expect([...mine.titles.values()]).toEqual(["Rapat desa 0"]);
    const outsider = await getBrainSummarySources(url, dodi.id, topic);
    expect(outsider).toEqual({ readyCount: 0, titles: new Map() });
  });

  it("ekstraksi untuk peta berawan: terbaca pemilik, tidak oleh orang luar; baris rusak dilewati", async () => {
    const [rec] = (await listRecordings(url, ayu.id, { query: "Rapat desa 1", page: 1 })).items;
    const data = { judul: "Bagian 1", poinKunci: [], konsep: [{ nama: "Dana desa", definisi: "Uang desa.", sumber: [0] }], hubungan: [], kutipan: [], tindakLanjut: [] };
    await withUser(url, ayu.id, (tx) =>
      tx.insert(extractions).values([
        { recordingId: rec.id, partSeq: 1, title: "Bagian 2", startMs: 60_000, endMs: 120_000, data: { rusak: true }, model: "uji" },
        { recordingId: rec.id, partSeq: 0, title: "Bagian 1", startMs: 0, endMs: 60_000, data, model: "uji" },
      ]),
    );
    const mine = await listExtractions(url, ayu.id, rec.id);
    expect(mine).toHaveLength(1);
    expect(mine[0].konsep[0].nama).toBe("Dana desa");
    expect(await listExtractions(url, dodi.id, rec.id)).toEqual([]);
  });

  it("ekstraksi beberapa rekaman dalam satu kueri: hanya yang boleh dibaca pengguna", async () => {
    const recs = (await listRecordings(url, ayu.id, { query: "Rapat desa", page: 1 })).items.map((r) => r.id);
    const mine = await loadExtractionsOf(url, ayu.id, recs);
    expect([...mine.values()].flat()).toHaveLength(1);
    expect((await loadExtractionsOf(url, dodi.id, recs)).size).toBe(0);
    expect((await loadExtractionsOf(url, ayu.id, [])).size).toBe(0);
  });

  it("peta brain berawan dari konsep gabungan: dua kelompok dan konsep penghubung; orang luar tidak melihat apa pun", async () => {
    const [rec] = (await listRecordings(url, ayu.id, { query: "Rapat desa 2", page: 1 })).items;
    await withUser(url, ayu.id, async (tx) => {
      const made = await tx
        .insert(concepts)
        .values(["Dana", "Jalan", "Jembatan", "Posyandu", "Bidan", "Imunisasi"].map((name) => ({ brainId: topic, name, definition: `Arti ${name}.` })))
        .returning({ id: concepts.id, name: concepts.name });
      const id = (name: string) => made.find((c) => c.name === name)!.id;
      await tx.insert(conceptRecordings).values(made.map((c) => ({ conceptId: c.id, recordingId: rec.id })));
      const link = (a: string, b: string) => ({ brainId: topic, fromConcept: id(a), toConcept: id(b), label: "terkait", support: 1 });
      await tx.insert(relations).values([
        link("Dana", "Jalan"), link("Jalan", "Jembatan"), link("Dana", "Jembatan"),
        link("Posyandu", "Bidan"), link("Bidan", "Imunisasi"), link("Posyandu", "Imunisasi"),
        link("Dana", "Posyandu"),
      ]);
    });
    const graph = await getBrainGraph(url, ayu.id, topic, "Lain-lain");
    expect(graph?.totalConcepts).toBe(6);
    expect(graph?.map.clouds).toHaveLength(2);
    expect(graph?.map.concepts.filter((c) => c.bridge).map((c) => c.nama).sort()).toEqual(["Dana", "Posyandu"]);
    expect(await getBrainGraph(url, dodi.id, topic, "Lain-lain")).toBeNull();
  });

  it("bagian atas halaman rekaman: data ringan tanpa transkrip", async () => {
    const [first] = (await listRecordings(url, ayu.id, { query: "Rapat desa 0", page: 1 })).items;
    expect(await getRecordingHeader(url, ayu.id, first.id)).toMatchObject({ title: "Rapat desa 0", mine: true, hasSummary: false });
    expect(await getRecordingHeader(url, dodi.id, first.id)).toBeNull();
    expect(await listChunks(url, dodi.id, first.id)).toEqual([]);
  });
});
