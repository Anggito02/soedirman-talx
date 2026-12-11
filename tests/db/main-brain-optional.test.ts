import { neon } from "@neondatabase/serverless";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { brainRecordings, brains, conceptRecordings, concepts, glossaryTerms, recordings, summaries } from "@/lib/db/schema";
import { glossaryHints } from "@/lib/glossary/store";
import { loadJob } from "@/lib/pipeline/store";
import { requestResummary, undoQueued } from "@/lib/recordings/summary-request";

/**
 * Rekaman lepas dari Main Brain (docs/PLAN.md bagian 30) terhadap Neon sungguhan: pemilik bisa mengeluarkan dan
 * memasukkan lagi rekamannya, summary dasar tetap ada, kamus Main Brain tetap dipakai, dan "Susun ulang summary" hanya
 * berlaku bila konteksnya berubah.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `mainopt-${Date.now()}`;
const dewi = { id: `${run}-dewi`, name: "Dewi" };
const eko = { id: `${run}-eko`, name: "Eko" };

const removeFromBrain = (userId: string, recordingId: string, brainId: string) =>
  withUser(url, userId, async (tx) => {
    const result = await tx.execute(sql`select remove_recording_from_brain(${recordingId}, ${brainId}) as ok`);
    return result.rows[0]?.ok === true;
  });

describe.skipIf(!url)("rekaman lepas dari Main Brain", () => {
  let dewiMain = "";
  let ekoMain = "";
  let recordingId = "";

  beforeAll(async () => {
    dewiMain = (await ensureAccount(url, dewi)).mainBrain.id;
    ekoMain = (await ensureAccount(url, eko)).mainBrain.id;
    recordingId = await withUser(url, dewi.id, async (tx) => {
      const [rec] = await tx
        .insert(recordings)
        .values({ ownerId: dewi.id, title: "Musyawarah", source: "uploaded", status: "done" })
        .returning({ id: recordings.id });
      await tx.insert(brainRecordings).values({ brainId: dewiMain, recordingId: rec.id, addedBy: dewi.id });
      // Summary dasar lama: tanpa catatan konteks, jadi dianggap pribadi.
      await tx.insert(summaries).values({ recordingId: rec.id, brainId: dewiMain, layers: { inti: "uji" }, quality: null, model: "uji", createdAt: new Date(Date.now() - 60 * 60_000) });
      const [concept] = await tx.insert(concepts).values({ brainId: dewiMain, name: "Dana desa" }).returning({ id: concepts.id });
      await tx.insert(conceptRecordings).values({ conceptId: concept.id, recordingId: rec.id });
      await tx.insert(glossaryTerms).values({ brainId: dewiMain, term: "Krajan" });
      return rec.id;
    });
  });

  afterAll(async () => {
    const db = neon(url);
    await db`delete from profiles where id in (${dewi.id}, ${eko.id})`;
  });

  it("susun ulang summary ditolak selama konteksnya masih cocok", async () => {
    expect(await requestResummary(url, dewi.id, recordingId)).toBe("tidak");
  });

  it("orang lain tidak bisa mengeluarkan rekaman dari Main Brain pemiliknya", async () => {
    expect(await removeFromBrain(eko.id, recordingId, dewiMain)).toBe(false);
    expect(await removeFromBrain(eko.id, recordingId, ekoMain)).toBe(false);
  });

  it("pemilik mengeluarkan rekaman dari Main Brain: summary dasar tetap, konsep Main Brain dari rekaman itu hilang", async () => {
    await withUser(url, dewi.id, (tx) => tx.update(brains).set({ contextSummary: "Profil uji" }).where(eq(brains.id, dewiMain)));
    expect(await removeFromBrain(dewi.id, recordingId, dewiMain)).toBe(true);
    // Profil pengetahuan Main Brain tidak ikut terhapus (bagian 36).
    const [main] = await withUser(url, dewi.id, (tx) => tx.select({ context: brains.contextSummary }).from(brains).where(eq(brains.id, dewiMain)));
    expect(main.context).toBe("Profil uji");
    const state = await withUser(url, dewi.id, async (tx) => ({
      recording: await tx.select({ id: recordings.id }).from(recordings).where(eq(recordings.id, recordingId)),
      member: await tx
        .select()
        .from(brainRecordings)
        .where(and(eq(brainRecordings.brainId, dewiMain), eq(brainRecordings.recordingId, recordingId))),
      summary: await tx.select({ id: summaries.recordingId }).from(summaries).where(eq(summaries.recordingId, recordingId)),
      concepts: await tx.select({ id: concepts.id }).from(concepts).where(eq(concepts.brainId, dewiMain)),
    }));
    expect(state.recording).toHaveLength(1);
    expect(state.member).toHaveLength(0);
    expect(state.summary).toHaveLength(1);
    expect(state.concepts).toHaveLength(0);
  });

  it("rekaman di luar Main Brain tetap memakai kamus Main Brain dan disusun netral", async () => {
    const hints = await withUser(url, dewi.id, (tx) => glossaryHints(tx, recordingId));
    expect(hints).toContain("Krajan");
    const job = await loadJob(url, dewi.id, recordingId);
    expect(job.inMainBrain).toBe(false);
    expect(job.glossary).toContain("Krajan");
  });

  it("susun ulang summary berlaku sekali setelah konteksnya berubah", async () => {
    expect(await requestResummary(url, eko.id, recordingId)).toBe("tidak");
    expect(await requestResummary(url, dewi.id, recordingId)).toBe("antre");
    expect(await requestResummary(url, dewi.id, recordingId)).toBe("tidak");
    const [row] = await withUser(url, dewi.id, (tx) =>
      tx.select({ status: recordings.status, pending: recordings.resummaryPending }).from(recordings).where(eq(recordings.id, recordingId)),
    );
    // Penanda susun ulang ikut diisi, untuk "Proses ulang" bila rantainya gagal di tengah (bagian 38).
    expect(row).toEqual({ status: "queued", pending: true });
    // Rantai gagal dimulai: rekaman kembali "done" dan penandanya dikosongkan.
    await undoQueued(url, dewi.id, recordingId, "done");
    const [undone] = await withUser(url, dewi.id, (tx) =>
      tx.select({ status: recordings.status, pending: recordings.resummaryPending }).from(recordings).where(eq(recordings.id, recordingId)),
    );
    expect(undone).toEqual({ status: "done", pending: false });
    expect(await requestResummary(url, dewi.id, recordingId)).toBe("antre");
  });

  it("summary yang baru disimpan tidak bisa langsung disusun ulang (jeda 10 menit)", async () => {
    // Seolah rantai tadi selesai: summary baru saja disimpan, lalu konteksnya berubah lagi.
    await withUser(url, dewi.id, async (tx) => {
      await tx.update(recordings).set({ status: "done" }).where(eq(recordings.id, recordingId));
      await tx.update(summaries).set({ createdAt: new Date() }).where(eq(summaries.recordingId, recordingId));
    });
    expect(await requestResummary(url, dewi.id, recordingId)).toBe("jeda");
    const [row] = await withUser(url, dewi.id, (tx) => tx.select({ status: recordings.status }).from(recordings).where(eq(recordings.id, recordingId)));
    expect(row.status).toBe("done");
    await withUser(url, dewi.id, (tx) =>
      tx.update(summaries).set({ createdAt: new Date(Date.now() - 11 * 60_000) }).where(eq(summaries.recordingId, recordingId)),
    );
    expect(await requestResummary(url, dewi.id, recordingId)).toBe("antre");
  });

  it("rekaman tanpa brain apa pun bisa dihapus beserta summary-nya (bagian 36)", async () => {
    const lone = await withUser(url, dewi.id, async (tx) => {
      const [rec] = await tx.insert(recordings).values({ ownerId: dewi.id, title: "Tanpa brain", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      await tx.insert(summaries).values({ recordingId: rec.id, brainId: dewiMain, layers: { inti: "uji" }, quality: null, model: "uji" });
      return rec.id;
    });
    const left = await withUser(url, dewi.id, async (tx) => {
      const deleted = await tx.delete(recordings).where(eq(recordings.id, lone)).returning({ id: recordings.id });
      const rest = await tx.select({ id: summaries.recordingId }).from(summaries).where(eq(summaries.recordingId, lone));
      return { deleted: deleted.length, rest: rest.length };
    });
    expect(left).toEqual({ deleted: 1, rest: 0 });
  });

  it("pemilik bisa memasukkan rekaman ke Main Brain lagi", async () => {
    await withUser(url, dewi.id, (tx) => tx.insert(brainRecordings).values({ brainId: dewiMain, recordingId, addedBy: dewi.id }));
    const job = await loadJob(url, dewi.id, recordingId);
    expect(job.inMainBrain).toBe(true);
  });
});
