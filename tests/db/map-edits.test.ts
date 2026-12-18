import { neon } from "@neondatabase/serverless";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { hashInviteToken, newInviteToken } from "@/lib/brains/invites";
import { withUser } from "@/lib/db/client";
import { brainInvites, brainRecordings, brains, mapEdits, recordings, summaries } from "@/lib/db/schema";
import type { ConceptDoc, MindMapDoc } from "@/lib/maps/edit-doc";
import { loadConceptEdits } from "@/lib/pipeline/brain-store";
import {
  acquireMapLock,
  currentSummaryAt,
  getMapEdit,
  getMapEditVersionDoc,
  listMapEditVersions,
  MAX_VERSIONS,
  releaseMapLock,
  renewMapLock,
  saveMapEdit,
  takeOverMapLock,
  type MapTarget,
} from "@/lib/maps/edit-store";

/**
 * Suntingan peta (docs/PLAN.md bagian 35, potongan 1) terhadap Neon sungguhan. Ayu pemilik rekaman dan Collective
 * Brain, Bima editor, Citra viewer, Dodi orang luar.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `map-${Date.now()}`;
const ayu = { id: `${run}-ayu`, name: "Ayu" };
const bima = { id: `${run}-bima`, name: "Bima" };
const citra = { id: `${run}-citra`, name: "Citra" };
const dodi = { id: `${run}-dodi`, name: "Dodi" };

const doc = (center: string): MindMapDoc => ({
  center,
  form: "dasar",
  branches: [{ id: "a", text: "Isu pertama", ms: null, origin: "ai", children: [] }],
});

describe.skipIf(!url)("suntingan peta", { timeout: 300_000 }, () => {
  let main: MapTarget;
  let team: MapTarget;

  beforeAll(async () => {
    const [a] = await Promise.all([ensureAccount(url, ayu), ensureAccount(url, bima), ensureAccount(url, citra), ensureAccount(url, dodi)]);
    const editorToken = newInviteToken();
    const viewerToken = newInviteToken();
    const ids = await withUser(url, ayu.id, async (tx) => {
      const [c] = await tx
        .insert(brains)
        .values({ type: "collective", ownerId: ayu.id, workspaceId: a.workspace.id, name: "Tim Peta" })
        .returning({ id: brains.id });
      const [r] = await tx.insert(recordings).values({ ownerId: ayu.id, title: "Rapat peta", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      await tx.insert(brainRecordings).values([
        { brainId: a.mainBrain.id, recordingId: r.id, addedBy: ayu.id },
        { brainId: c.id, recordingId: r.id, addedBy: ayu.id },
      ]);
      await tx.insert(brainInvites).values([
        { brainId: c.id, tokenHash: await hashInviteToken(editorToken), role: "editor", createdBy: ayu.id, expiresAt: new Date(Date.now() + 600_000) },
        { brainId: c.id, tokenHash: await hashInviteToken(viewerToken), role: "viewer", createdBy: ayu.id, expiresAt: new Date(Date.now() + 600_000) },
      ]);
      return { collective: c.id, recording: r.id };
    });
    const accept = (userId: string, token: string) => withUser(url, userId, (tx) => tx.execute(sql`select accept_brain_invite(${token})`));
    await accept(bima.id, editorToken);
    await accept(citra.id, viewerToken);
    main = { recordingId: ids.recording, brainId: a.mainBrain.id, kind: "mindmap" };
    team = { recordingId: ids.recording, brainId: ids.collective, kind: "mindmap" };
  }, 120_000);

  afterAll(async () => {
    const db = neon(url);
    await db`delete from profiles where id in (${ayu.id}, ${bima.id}, ${citra.id}, ${dodi.id})`;
  });

  it("tabel baru memakai Row Level Security dan bisa diakses app_user", async () => {
    const db = neon(url);
    const rows = await db`
      select c.relname, c.relrowsecurity, has_table_privilege('app_user', c.oid, 'UPDATE') as can_update
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname in ('map_edits', 'map_edit_versions')`;
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row).toMatchObject({ relrowsecurity: true, can_update: true });
  });

  it("versi Main Brain hanya disunting pemilik rekaman", async () => {
    expect(await acquireMapLock(url, bima.id, main, { doc: doc("Bima"), sourceHash: null })).toEqual({ ok: false, reason: "forbidden" });
    const lock = await acquireMapLock(url, ayu.id, main, { doc: doc("Rapat peta"), sourceHash: "h1" });
    expect(lock.ok).toBe(true);
    // Anggota tim tidak membaca suntingan versi pribadi Ayu.
    expect(await getMapEdit(url, bima.id, main)).toBeNull();
    await releaseMapLock(url, ayu.id, main);
  });

  it("viewer dan orang luar tidak bisa menyunting versi tim", async () => {
    expect(await acquireMapLock(url, citra.id, team, { doc: doc("Citra"), sourceHash: null })).toEqual({ ok: false, reason: "forbidden" });
    expect(await acquireMapLock(url, dodi.id, team, { doc: doc("Dodi"), sourceHash: null })).toEqual({ ok: false, reason: "forbidden" });
  });

  it("dua penyunting berebut kunci: hanya satu yang berhasil", async () => {
    const [first, second] = await Promise.all([
      acquireMapLock(url, ayu.id, team, { doc: doc("Versi tim"), sourceHash: "h1" }),
      acquireMapLock(url, bima.id, team, { doc: doc("Versi tim"), sourceHash: "h1" }),
    ]);
    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    const loser = first.ok ? second : first;
    expect(loser).toMatchObject({ ok: false, reason: "locked" });
    const winner = first.ok ? ayu : bima;
    await releaseMapLock(url, winner.id, team);
  });

  it("simpan ditolak tanpa kunci atau dengan versi kedaluwarsa, dan tidak menimpa diam-diam", async () => {
    const lock = await acquireMapLock(url, bima.id, team, { doc: doc("Versi tim"), sourceHash: "h1" });
    if (!lock.ok) throw new Error("kunci gagal");
    const base = lock.edit.version;
    expect(await saveMapEdit(url, ayu.id, team, { doc: doc("Ayu tanpa kunci"), baseVersion: base })).toEqual({ ok: false, reason: "lock" });
    const saved = await saveMapEdit(url, bima.id, team, { doc: doc("Suntingan Bima"), baseVersion: base });
    expect(saved).toEqual({ ok: true, version: base + 1 });
    expect(await saveMapEdit(url, bima.id, team, { doc: doc("Dari tab lama"), baseVersion: base })).toEqual({ ok: false, reason: "version" });
    expect(await saveMapEdit(url, bima.id, team, { doc: { center: "" }, baseVersion: base + 1 })).toEqual({ ok: false, reason: "invalid" });
    expect(await renewMapLock(url, bima.id, team)).toBe(true);
    // Viewer membaca suntingan terbaru beserta siapa yang sedang menyunting.
    const seen = await getMapEdit(url, citra.id, team);
    expect(seen?.doc).toMatchObject({ center: "Suntingan Bima" });
    expect(seen?.lockedBy).toBe("Bima");
    expect(await getMapEdit(url, dodi.id, team)).toBeNull();
  });

  it("pemilik brain mengambil alih kunci, dan simpan penyunting lama ditolak", async () => {
    const before = await getMapEdit(url, bima.id, team);
    if (!before) throw new Error("suntingan tidak ada");
    expect(await takeOverMapLock(url, bima.id, team)).toEqual({ ok: false, reason: "forbidden" });
    const taken = await takeOverMapLock(url, ayu.id, team);
    expect(taken.ok).toBe(true);
    expect(await saveMapEdit(url, bima.id, team, { doc: doc("Bima terlambat"), baseVersion: before.version })).toEqual({ ok: false, reason: "lock" });
    expect(await renewMapLock(url, bima.id, team)).toBe(false);
    if (!taken.ok) return;
    expect(await saveMapEdit(url, ayu.id, team, { doc: doc("Ayu"), baseVersion: taken.edit.version })).toMatchObject({ ok: true });
    await releaseMapLock(url, ayu.id, team);
  });

  it("riwayat menyimpan paling banyak 10 versi", async () => {
    for (let i = 0; i < MAX_VERSIONS + 2; i++) {
      const lock = await acquireMapLock(url, ayu.id, main, { doc: doc("x"), sourceHash: null });
      if (!lock.ok) throw new Error("kunci gagal");
      await saveMapEdit(url, ayu.id, main, { doc: doc(`Sesi ${i}`), baseVersion: lock.edit.version });
      await releaseMapLock(url, ayu.id, main);
    }
    const versions = await listMapEditVersions(url, ayu.id, main);
    expect(versions).toHaveLength(MAX_VERSIONS);
    expect(await listMapEditVersions(url, bima.id, main)).toEqual([]);
  });

  it("peta brain memakai peta konsep suntingan versi yang sesuai, dan sidik AI bisa diperbarui (potongan 5)", async () => {
    const concept = (nama: string): ConceptDoc => ({
      clouds: [{ id: "c1", judul: "Dana" }],
      concepts: [{ key: "k0", nama, definisi: "", cloud: "c1", origin: "user" }],
      relations: [],
    });
    const edited = async (userId: string, where: MapTarget, nama: string) => {
      const lock = await acquireMapLock(url, userId, where, { doc: concept("awal"), sourceHash: "lama" });
      if (!lock.ok) throw new Error("kunci gagal");
      const saved = await saveMapEdit(url, userId, where, { doc: concept(nama), baseVersion: lock.edit.version, sourceHash: "baru" });
      await releaseMapLock(url, userId, where);
      return saved;
    };
    const baseConcept = { ...main, kind: "concept" as const };
    const teamConcept = { ...team, kind: "concept" as const };
    expect(await edited(ayu.id, baseConcept, "Dana desa pribadi")).toMatchObject({ ok: true });
    expect(await edited(bima.id, teamConcept, "Dana desa tim")).toMatchObject({ ok: true });
    expect((await getMapEdit(url, ayu.id, baseConcept))?.sourceHash).toBe("baru");
    // Main Brain memakai suntingan summary dasar; Collective Brain memakai suntingan versi tim.
    const forMain = await loadConceptEdits(url, ayu.id, main.brainId, [main.recordingId]);
    expect(forMain.get(main.recordingId)?.concepts[0].nama).toBe("Dana desa pribadi");
    const forTeam = await loadConceptEdits(url, bima.id, team.brainId, [team.recordingId]);
    expect(forTeam.get(team.recordingId)?.concepts[0].nama).toBe("Dana desa tim");
    // Anggota tim tidak membaca suntingan versi pribadi pemilik lewat jalur Main Brain-nya sendiri.
    expect((await loadConceptEdits(url, bima.id, main.brainId, [main.recordingId])).size).toBe(0);
  });

  it("dikembalikan ke versi AI: bukan suntingan lagi, dan penyunting berikutnya memakai versi AI terbaru (bagian 36)", async () => {
    const concept = (nama: string): ConceptDoc => ({
      clouds: [{ id: "c1", judul: "Dana" }],
      concepts: [{ key: "k0", nama, definisi: "", cloud: "c1", origin: "ai" }],
      relations: [],
    });
    const baseConcept = { ...main, kind: "concept" as const };
    // Suntingan dari tes sebelumnya ada; pemilik mengembalikannya ke versi AI.
    const lock = await acquireMapLock(url, ayu.id, baseConcept, { doc: concept("AI lama"), sourceHash: "ai-1" });
    if (!lock.ok) throw new Error("kunci gagal");
    expect(lock.edit.doc).toMatchObject({ concepts: [{ nama: "Dana desa pribadi" }] });
    const saved = await saveMapEdit(url, ayu.id, baseConcept, { doc: concept("AI lama"), baseVersion: lock.edit.version, asli: true });
    expect(saved).toMatchObject({ ok: true });
    await releaseMapLock(url, ayu.id, baseConcept);
    // Pembaca melihat versi AI tanpa "Disunting", dan peta brain kembali memakai konsep ekstraksi.
    expect((await getMapEdit(url, ayu.id, baseConcept))?.editedAt ?? null).toBeNull();
    expect((await loadConceptEdits(url, ayu.id, main.brainId, [main.recordingId])).size).toBe(0);
    // Suntingan lama tetap di Riwayat.
    expect((await listMapEditVersions(url, ayu.id, baseConcept)).length).toBeGreaterThan(0);
    // Summary disusun ulang: penyunting berikutnya memakai versi AI terbaru, bukan versi AI yang tersimpan.
    const again = await acquireMapLock(url, ayu.id, baseConcept, { doc: concept("AI baru"), sourceHash: "ai-2" });
    if (!again.ok) throw new Error("kunci gagal");
    expect(again.edit.doc).toMatchObject({ concepts: [{ nama: "AI baru" }] });
    expect(again.edit.sourceHash).toBe("ai-2");
    await releaseMapLock(url, ayu.id, baseConcept);
  });

  it("dikembalikan ke versi AI dalam sesi yang sama: suntingan sesi itu tersalin ke Riwayat (bagian 38)", async () => {
    const concept = (nama: string): ConceptDoc => ({
      clouds: [{ id: "c1", judul: "Dana" }],
      concepts: [{ key: "k0", nama, definisi: "", cloud: "c1", origin: "ai" }],
      relations: [],
    });
    const baseConcept = { ...main, kind: "concept" as const };
    const lock = await acquireMapLock(url, ayu.id, baseConcept, { doc: concept("AI sesi"), sourceHash: "ai-3" });
    if (!lock.ok) throw new Error("kunci gagal");
    const before = (await listMapEditVersions(url, ayu.id, baseConcept)).length;
    const edited = await saveMapEdit(url, ayu.id, baseConcept, { doc: concept("Suntingan sesi"), baseVersion: lock.edit.version });
    if (!edited.ok) throw new Error("simpan gagal");
    const reverted = await saveMapEdit(url, ayu.id, baseConcept, { doc: concept("AI sesi"), baseVersion: edited.version, asli: true });
    expect(reverted).toMatchObject({ ok: true });
    await releaseMapLock(url, ayu.id, baseConcept);
    const versions = await listMapEditVersions(url, ayu.id, baseConcept);
    expect(versions.length).toBe(Math.min(before + 1, MAX_VERSIONS));
    const copy = await getMapEditVersionDoc(url, ayu.id, baseConcept, versions[0].id);
    expect(copy).toMatchObject({ concepts: [{ nama: "Suntingan sesi" }] });
  });

  it("kembali ke versi AI tanpa suntingan sesi, atau dengan versi basi: Riwayat tidak bertambah (bagian 38)", async () => {
    const concept = (nama: string): ConceptDoc => ({
      clouds: [{ id: "c1", judul: "Dana" }],
      concepts: [{ key: "k0", nama, definisi: "", cloud: "c1", origin: "ai" }],
      relations: [],
    });
    const baseConcept = { ...main, kind: "concept" as const };
    const lock = await acquireMapLock(url, ayu.id, baseConcept, { doc: concept("AI tetap"), sourceHash: "ai-4" });
    if (!lock.ok) throw new Error("kunci gagal");
    const before = (await listMapEditVersions(url, ayu.id, baseConcept)).length;
    // Belum ada suntingan dalam sesi ini (peta masih versi AI): tidak ada yang perlu disalin.
    const same = await saveMapEdit(url, ayu.id, baseConcept, { doc: concept("AI tetap"), baseVersion: lock.edit.version, asli: true });
    if (!same.ok) throw new Error("simpan gagal");
    expect((await listMapEditVersions(url, ayu.id, baseConcept)).length).toBe(before);
    // Suntingan lalu kembali ke versi AI dengan nomor versi basi: ditolak, tanpa salinan.
    const edited = await saveMapEdit(url, ayu.id, baseConcept, { doc: concept("Suntingan lain"), baseVersion: same.version });
    if (!edited.ok) throw new Error("simpan gagal");
    const stale = await saveMapEdit(url, ayu.id, baseConcept, { doc: concept("AI tetap"), baseVersion: same.version, asli: true });
    expect(stale).toEqual({ ok: false, reason: "version" });
    expect((await listMapEditVersions(url, ayu.id, baseConcept)).length).toBe(before);
    await releaseMapLock(url, ayu.id, baseConcept);
  });

  it("waktu summary untuk segel versi AI: terbaca penyunting, tidak oleh orang luar (bagian 38)", async () => {
    expect(await currentSummaryAt(url, ayu.id, main)).toBeNull();
    await withUser(url, ayu.id, (tx) => tx.insert(summaries).values({ recordingId: main.recordingId, brainId: main.brainId, layers: {}, model: "uji" }));
    const at = await currentSummaryAt(url, ayu.id, main);
    expect(at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // Stabil antarbaca, jadi segel yang dibuat saat render cocok saat disimpan.
    expect(await currentSummaryAt(url, ayu.id, main)).toBe(at);
    expect(await currentSummaryAt(url, dodi.id, main)).toBeNull();
    await withUser(url, ayu.id, (tx) => tx.delete(summaries).where(eq(summaries.recordingId, main.recordingId)));
  });

  it("suntingan versi tim tidak terbaca lagi setelah rekaman dikeluarkan dari Collective Brain (migrasi 0033)", async () => {
    const recordingId = await withUser(url, ayu.id, async (tx) => {
      const [r] = await tx.insert(recordings).values({ ownerId: ayu.id, title: "Rapat ditarik", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      await tx.insert(brainRecordings).values({ brainId: team.brainId, recordingId: r.id, addedBy: ayu.id });
      return r.id;
    });
    const target: MapTarget = { recordingId, brainId: team.brainId, kind: "mindmap" };
    const lock = await acquireMapLock(url, bima.id, target, { doc: doc("Awal"), sourceHash: null });
    if (!lock.ok) throw new Error("kunci gagal");
    await saveMapEdit(url, bima.id, target, { doc: doc("Suntingan tim"), baseVersion: lock.edit.version });
    await releaseMapLock(url, bima.id, target);
    expect((await getMapEdit(url, citra.id, target))?.doc).toMatchObject({ center: "Suntingan tim" });
    const removed = await withUser(url, ayu.id, async (tx) => (await tx.execute(sql`select remove_recording_from_brain(${recordingId}, ${team.brainId}) as ok`)).rows[0]);
    expect(removed).toEqual({ ok: true });
    expect(await getMapEdit(url, citra.id, target)).toBeNull();
    expect(await getMapEdit(url, bima.id, target)).toBeNull();
    const db = neon(url);
    const [left] = await db`select count(*) as n from map_edits where recording_id = ${recordingId}`;
    expect(left).toEqual({ n: "0" });
  });

  it("menghapus rekaman menghapus suntingannya", async () => {
    await withUser(url, ayu.id, (tx) => tx.delete(recordings).where(eq(recordings.id, main.recordingId)));
    const db = neon(url);
    const [left] = await db`select count(*) as n from map_edits where recording_id = ${main.recordingId}`;
    expect(left).toEqual({ n: "0" });
    expect(await withUser(url, ayu.id, (tx) => tx.select().from(mapEdits).where(eq(mapEdits.recordingId, main.recordingId)))).toEqual([]);
  });
});
