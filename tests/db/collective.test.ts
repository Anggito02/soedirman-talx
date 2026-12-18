import { neon } from "@neondatabase/serverless";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { hashInviteToken, newInviteToken } from "@/lib/brains/invites";
import { withUser } from "@/lib/db/client";
import {
  brainInvites,
  brainMembers,
  brainRecordings,
  brains,
  brainSummaries,
  conceptRecordings,
  concepts,
  extractions,
  glossaryTerms,
  profiles,
  recordingChunks,
  recordings,
  summaries,
  transcriptSegments,
} from "@/lib/db/schema";
import { loadBrainSource } from "@/lib/pipeline/brain-store";
import { listExtractions } from "@/lib/recordings/queries";
import { claimKhusus, inRetryCooldown, releaseKhusus, releaseKhususWithCooldown, saveKhusus } from "@/lib/pipeline/format";

/**
 * Hak akses Collective Brain (docs/PLAN.md bagian 6, aturan 1 sampai 5 dan 7; Fase 3 potongan pertama) terhadap
 * Neon sungguhan. Ayu membuat brain, Bima bergabung sebagai editor, Citra sebagai viewer, dan Dodi orang luar.
 * Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `col-${Date.now()}`;
const ayu = { id: `${run}-ayu`, name: "Ayu" };
const bima = { id: `${run}-bima`, name: "Bima" };
const citra = { id: `${run}-citra`, name: "Citra" };
const dodi = { id: `${run}-dodi`, name: "Dodi" };

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => "",
    (e: unknown) => [e, (e as Error | null)?.cause].map((x) => (x instanceof Error ? x.message : "")).join(" | "),
  );

const layers = (inti: string) => ({
  inti,
  poinKunci: [],
  tindakLanjut: [],
  topik: [],
  peta: { konsep: [], hubungan: [] },
});

describe.skipIf(!url)("Collective Brain", { timeout: 120_000 }, () => {
  let collective = "";
  let ayuMain = "";
  let ayuPrivate = "";
  let ayuRec = "";
  let ayuSecret = "";
  let bimaRec = "";
  let citraRec = "";
  let editorToken = "";
  let viewerToken = "";

  const accept = (userId: string, token: string) =>
    withUser(url, userId, async (tx) => (await tx.execute(sql`select accept_brain_invite(${token}) as id`)).rows[0]);

  beforeAll(async () => {
    const [a] = await Promise.all([ensureAccount(url, ayu), ensureAccount(url, bima), ensureAccount(url, citra), ensureAccount(url, dodi)]);
    ayuMain = a.mainBrain.id;
    editorToken = newInviteToken();
    viewerToken = newInviteToken();
    ({ collective, ayuPrivate, ayuRec, ayuSecret } = await withUser(url, ayu.id, async (tx) => {
      const [c] = await tx
        .insert(brains)
        .values({ type: "collective", ownerId: ayu.id, workspaceId: a.workspace.id, name: "Tim Desa" })
        .returning({ id: brains.id });
      const [p] = await tx.insert(brains).values({ type: "private", ownerId: ayu.id, name: "Catatan Ayu" }).returning({ id: brains.id });
      const [r] = await tx.insert(recordings).values({ ownerId: ayu.id, title: "Rapat bersama", source: "uploaded", status: "done" }).returning({ id: recordings.id });
      const [s] = await tx.insert(recordings).values({ ownerId: ayu.id, title: "Rahasia Ayu", source: "uploaded" }).returning({ id: recordings.id });
      await tx.insert(brainRecordings).values([
        { brainId: ayuMain, recordingId: r.id, addedBy: ayu.id },
        { brainId: c.id, recordingId: r.id, addedBy: ayu.id },
        { brainId: p.id, recordingId: s.id, addedBy: ayu.id },
      ]);
      await tx.insert(transcriptSegments).values({ recordingId: r.id, seq: 0, chunkSeq: 0, startMs: 0, endMs: 1000, text: "halo tim" });
      await tx.insert(extractions).values({ recordingId: r.id, partSeq: 0, title: "Bagian", startMs: 0, endMs: 1000, data: {}, model: "uji" });
      await tx.insert(recordingChunks).values({ recordingId: r.id, seq: 0, r2Key: "uji/0", mimeType: "audio/webm", sizeBytes: 1, startMs: 0 });
      // Summary pribadi (Main Brain) dan summary versi Collective Brain.
      await tx.insert(summaries).values([
        { recordingId: r.id, brainId: ayuMain, layers: layers("versi pribadi Ayu"), model: "uji" },
        { recordingId: r.id, brainId: c.id, layers: layers("versi tim"), model: "uji" },
      ]);
      await tx.insert(brainInvites).values([
        { brainId: c.id, tokenHash: await hashInviteToken(editorToken), role: "editor", createdBy: ayu.id, expiresAt: new Date(Date.now() + 10 * 60_000) },
        { brainId: c.id, tokenHash: await hashInviteToken(viewerToken), role: "viewer", createdBy: ayu.id, expiresAt: new Date(Date.now() + 10 * 60_000) },
      ]);
      return { collective: c.id, ayuPrivate: p.id, ayuRec: r.id, ayuSecret: s.id };
    }));
    await accept(bima.id, editorToken);
    await accept(citra.id, viewerToken);
    bimaRec = await withUser(url, bima.id, async (tx) => {
      const [r] = await tx.insert(recordings).values({ ownerId: bima.id, title: "Rekaman Bima", source: "uploaded" }).returning({ id: recordings.id });
      return r.id;
    });
    citraRec = await withUser(url, citra.id, async (tx) => {
      const [r] = await tx.insert(recordings).values({ ownerId: citra.id, title: "Rekaman Citra", source: "uploaded" }).returning({ id: recordings.id });
      return r.id;
    });
    // Persiapan memakai banyak permintaan ke Neon; batas bawaan 30 detik terlalu ketat saat jaringan lambat.
  }, 120_000);

  afterAll(async () => {
    const db = neon(url);
    await db`delete from profiles where id in (${ayu.id}, ${bima.id}, ${citra.id}, ${dodi.id})`;
  });

  it("bagian khusus: klaim sekali, simpan hanya oleh pemilik, lapis lain tetap utuh (docs/PLAN.md bagian 23)", async () => {
    const target = { recordingId: ayuRec, brainId: ayuMain };
    const khusus = { jenis: "meeting" as const, versi: 2, tugas: [{ apa: "Siapkan usulan", siapa: "Ayu", tenggat: "", sumber: [0] }], isu: [] };
    const oldKhusus = { jenis: "meeting" as const, tugas: [{ apa: "Siapkan usulan", siapa: "Ayu", tenggat: "", sumber: [0] }] };
    const readLayers = async () =>
      (await withUser(url, ayu.id, (tx) => tx.select({ layers: summaries.layers }).from(summaries).where(and(eq(summaries.recordingId, ayuRec), eq(summaries.brainId, ayuMain)))))[0]
        .layers as Record<string, unknown>;

    // Orang lain tidak bisa mengklaim atau menulis summary pribadi Ayu: editor dan viewer Collective Brain, dan orang luar.
    for (const other of [bima, citra, dodi]) {
      expect(await claimKhusus(url, other.id, target)).toBe(false);
      expect(await saveKhusus(url, other.id, target, khusus)).toBe(false);
    }
    // Klaim hanya berhasil sekali; permintaan serentak kedua ditolak.
    expect(await claimKhusus(url, ayu.id, target)).toBe(true);
    expect(await claimKhusus(url, ayu.id, target)).toBe(false);
    // Bila gagal, klaim dilepas dan bisa diambil lagi.
    await releaseKhusus(url, ayu.id, target);
    expect(await claimKhusus(url, ayu.id, target)).toBe(true);
    // Bagian khusus lama (tanpa versi) masih boleh disusun ulang sekali untuk mind map per jenis sesi (bagian 33).
    expect(await saveKhusus(url, ayu.id, target, oldKhusus, { onlyIfMissing: true })).toBe(true);
    expect(await claimKhusus(url, ayu.id, target)).toBe(true);
    // Simpan menghapus klaim, mengisi khusus, dan tidak menyentuh lapis lain.
    expect(await saveKhusus(url, ayu.id, target, khusus, { onlyIfMissing: true })).toBe(true);
    const saved = await readLayers();
    expect(saved.khusus).toEqual(khusus);
    expect(saved.inti).toBe("versi pribadi Ayu");
    expect(saved).not.toHaveProperty("khususKlaim");
    // Sudah ada dan sudah versi terbaru: simpan bersyarat dan klaim baru ditolak.
    expect(await saveKhusus(url, ayu.id, target, { ...khusus, tugas: [] }, { onlyIfMissing: true })).toBe(false);
    expect(await claimKhusus(url, ayu.id, target)).toBe(false);
    expect((await readLayers()).khusus).toEqual(khusus);
  });

  it("penyusunan ulang tanpa bahan mind map: jeda 10 menit di klaim atomik, penanda dihapus saat berhasil (bagian 33)", async () => {
    const target = { recordingId: ayuRec, brainId: ayuMain };
    const layersOf = async () =>
      (await withUser(url, ayu.id, (tx) => tx.select({ layers: summaries.layers }).from(summaries).where(and(eq(summaries.recordingId, ayuRec), eq(summaries.brainId, ayuMain)))))[0]
        .layers as Record<string, unknown>;
    // Kembalikan ke bagian khusus versi lama supaya penyusunan ulang diizinkan.
    await neon(url)`update summaries set layers = layers || '{"khusus": {"jenis": "meeting", "tugas": []}}'::jsonb
      where recording_id = ${ayuRec} and brain_id = ${ayuMain}`;
    expect(await claimKhusus(url, ayu.id, target)).toBe(true);
    await releaseKhususWithCooldown(url, ayu.id, target);
    const cooling = await layersOf();
    expect(cooling).not.toHaveProperty("khususKlaim");
    expect(inRetryCooldown(cooling)).toBe(true);
    // Masih dalam jeda: klaim ditolak, juga bila dua permintaan datang bersamaan.
    expect(await Promise.all([claimKhusus(url, ayu.id, target), claimKhusus(url, ayu.id, target)])).toEqual([false, false]);
    // Jeda lewat: klaim boleh lagi, dan simpan yang berhasil menghapus penanda jeda.
    await neon(url)`update summaries set layers = jsonb_set(layers, '{khususCoba}', to_jsonb(now() - interval '11 minutes'))
      where recording_id = ${ayuRec} and brain_id = ${ayuMain}`;
    expect(inRetryCooldown(await layersOf())).toBe(false);
    expect(await claimKhusus(url, ayu.id, target)).toBe(true);
    const khusus = { jenis: "meeting" as const, versi: 2, tugas: [], isu: [{ pertanyaan: "Di mana?", sumber: [0], usulan: [], keputusan: [] }] };
    expect(await saveKhusus(url, ayu.id, target, khusus, { onlyIfMissing: true })).toBe(true);
    const saved = await layersOf();
    expect(saved).not.toHaveProperty("khususCoba");
    expect(saved).not.toHaveProperty("khususKlaim");
  });

  it("undangan memberi peran yang benar; anggota yang sudah ada tidak berubah peran; pembuat tetap pemilik", async () => {
    const members = await withUser(url, ayu.id, (tx) => tx.select().from(brainMembers).where(eq(brainMembers.brainId, collective)));
    expect(Object.fromEntries(members.map((m) => [m.userId, m.role]))).toEqual({ [bima.id]: "editor", [citra.id]: "viewer" });
    // Citra memakai tautan editor: perannya tetap viewer.
    await accept(citra.id, editorToken);
    const [still] = await withUser(url, citra.id, (tx) =>
      tx.select().from(brainMembers).where(and(eq(brainMembers.brainId, collective), eq(brainMembers.userId, citra.id))),
    );
    expect(still.role).toBe("viewer");
    // Pembuat memakai tautannya sendiri: tidak menjadi baris anggota.
    await accept(ayu.id, viewerToken);
    const ayuRow = await withUser(url, ayu.id, (tx) =>
      tx.select().from(brainMembers).where(and(eq(brainMembers.brainId, collective), eq(brainMembers.userId, ayu.id))),
    );
    expect(ayuRow).toEqual([]);
  });

  it("undangan yang dicabut, kedaluwarsa, atau palsu ditolak", async () => {
    const revoked = newInviteToken();
    const expired = newInviteToken();
    await withUser(url, ayu.id, async (tx) => {
      await tx.insert(brainInvites).values([
        { brainId: collective, tokenHash: await hashInviteToken(revoked), role: "editor", createdBy: ayu.id, expiresAt: new Date(Date.now() + 10 * 60_000), revokedAt: new Date() },
        { brainId: collective, tokenHash: await hashInviteToken(expired), role: "editor", createdBy: ayu.id, expiresAt: new Date(Date.now() - 1000) },
      ]);
    });
    expect(await failure(accept(dodi.id, revoked))).toMatch(/invite_invalid/);
    expect(await failure(accept(dodi.id, expired))).toMatch(/invite_invalid/);
    expect(await failure(accept(dodi.id, newInviteToken()))).toMatch(/invite_invalid/);
    const dodiSees = await withUser(url, dodi.id, (tx) => tx.select().from(brains).where(eq(brains.id, collective)));
    expect(dodiSees).toEqual([]);
  });

  it("aturan 1: anggota membaca rekaman, transkrip, ekstraksi, dan audio di brain itu; orang luar tidak", async () => {
    for (const member of [bima, citra]) {
      const [rec] = await withUser(url, member.id, (tx) => tx.select().from(recordings).where(eq(recordings.id, ayuRec)));
      expect(rec?.title).toBe("Rapat bersama");
      expect(await withUser(url, member.id, (tx) => tx.select().from(transcriptSegments).where(eq(transcriptSegments.recordingId, ayuRec)))).toHaveLength(1);
      expect(await withUser(url, member.id, (tx) => tx.select().from(extractions).where(eq(extractions.recordingId, ayuRec)))).toHaveLength(1);
      expect(await withUser(url, member.id, (tx) => tx.select().from(recordingChunks).where(eq(recordingChunks.recordingId, ayuRec)))).toHaveLength(1);
    }
    expect(await withUser(url, dodi.id, (tx) => tx.select().from(recordings).where(eq(recordings.id, ayuRec)))).toEqual([]);
    expect(await withUser(url, dodi.id, (tx) => tx.select().from(transcriptSegments).where(eq(transcriptSegments.recordingId, ayuRec)))).toEqual([]);
    // Rekaman Ayu yang hanya ada di Private Brain-nya tidak terlihat anggota.
    expect(await withUser(url, bima.id, (tx) => tx.select().from(recordings).where(eq(recordings.id, ayuSecret)))).toEqual([]);
    // Anggota hanya membaca: tidak bisa mengubah transkrip rekaman orang lain.
    await withUser(url, bima.id, (tx) => tx.update(transcriptSegments).set({ editedText: "diubah" }).where(eq(transcriptSegments.recordingId, ayuRec)));
    const [seg] = await withUser(url, ayu.id, (tx) => tx.select().from(transcriptSegments).where(eq(transcriptSegments.recordingId, ayuRec)));
    expect(seg.editedText).toBeNull();
  });

  it("ekstraksi untuk peta berawan lewat listExtractions: terbaca editor dan viewer brain, tidak oleh orang luar", async () => {
    const data = { judul: "Bagian 2", poinKunci: [], konsep: [{ nama: "Dana desa", definisi: "Uang desa.", sumber: [0] }], hubungan: [], kutipan: [], tindakLanjut: [] };
    await withUser(url, ayu.id, (tx) =>
      tx.insert(extractions).values({ recordingId: ayuRec, partSeq: 1, title: "Bagian 2", startMs: 1000, endMs: 2000, data, model: "uji" }),
    );
    try {
      for (const member of [bima, citra]) {
        const found = await listExtractions(url, member.id, ayuRec);
        // Baris bagian 0 berisi data kosong dan dilewati; bagian 1 terbaca.
        expect(found.map((e) => e.konsep[0]?.nama)).toEqual(["Dana desa"]);
      }
      expect(await listExtractions(url, dodi.id, ayuRec)).toEqual([]);
    } finally {
      // Dihapus juga bila asersi gagal, supaya data uji tidak tertinggal di database bersama.
      await withUser(url, ayu.id, (tx) => tx.delete(extractions).where(and(eq(extractions.recordingId, ayuRec), eq(extractions.partSeq, 1))));
    }
  });

  it("aturan 2: Main Brain dan Private Brain tetap hanya untuk pemiliknya", async () => {
    for (const member of [bima, citra, dodi]) {
      const seen = await withUser(url, member.id, (tx) => tx.select().from(brains).where(eq(brains.ownerId, ayu.id)));
      expect(seen.map((b) => b.id).filter((id) => id === ayuMain || id === ayuPrivate)).toEqual([]);
    }
    const [shared] = await withUser(url, citra.id, (tx) => tx.select().from(brains).where(eq(brains.id, collective)));
    expect(shared.name).toBe("Tim Desa");
  });

  it("aturan 3: viewer hanya membaca, editor menyunting, owner mengelola anggota dan menghapus", async () => {
    // Viewer tidak bisa menambah istilah atau mengubah brain.
    expect(await failure(withUser(url, citra.id, (tx) => tx.insert(glossaryTerms).values({ brainId: collective, term: "Dusun" })))).toMatch(
      /row-level security/,
    );
    await withUser(url, citra.id, (tx) => tx.update(brains).set({ name: "Diretas" }).where(eq(brains.id, collective)));
    // Editor menambah istilah, tetapi tidak bisa mengubah peran, membuat undangan, atau menghapus brain.
    await withUser(url, bima.id, (tx) => tx.insert(glossaryTerms).values({ brainId: collective, term: "Dusun" }));
    await withUser(url, bima.id, (tx) => tx.update(brainMembers).set({ role: "owner" }).where(eq(brainMembers.userId, bima.id)));
    expect(
      await failure(
        withUser(url, bima.id, async (tx) =>
          tx.insert(brainInvites).values({ brainId: collective, tokenHash: await hashInviteToken(newInviteToken()), role: "editor", createdBy: bima.id, expiresAt: new Date(Date.now() + 10 * 60_000) }),
        ),
      ),
    ).toMatch(/row-level security/);
    await withUser(url, bima.id, (tx) => tx.delete(brains).where(eq(brains.id, collective)));
    const [brain] = await withUser(url, ayu.id, (tx) => tx.select().from(brains).where(eq(brains.id, collective)));
    expect(brain.name).toBe("Tim Desa");
    const roles = await withUser(url, ayu.id, (tx) => tx.select().from(brainMembers).where(eq(brainMembers.brainId, collective)));
    expect(roles.find((m) => m.userId === bima.id)?.role).toBe("editor");
    // Pemilik tambahan (peran owner) tidak bisa mengambil alih kepemilikan brain.
    await withUser(url, ayu.id, (tx) => tx.update(brainMembers).set({ role: "owner" }).where(and(eq(brainMembers.brainId, collective), eq(brainMembers.userId, bima.id))));
    expect(await failure(withUser(url, bima.id, (tx) => tx.update(brains).set({ ownerId: bima.id }).where(eq(brains.id, collective))))).toMatch(
      /Pemilik brain tidak bisa diubah/,
    );
    await withUser(url, ayu.id, (tx) => tx.update(brainMembers).set({ role: "editor" }).where(and(eq(brainMembers.brainId, collective), eq(brainMembers.userId, bima.id))));
  });

  it("nama terlihat oleh sesama anggota saja", async () => {
    const seenByBima = await withUser(url, bima.id, (tx) => tx.select().from(profiles).where(eq(profiles.id, citra.id)));
    expect(seenByBima.map((p) => p.name)).toEqual(["Citra"]);
    const seenByDodi = await withUser(url, dodi.id, (tx) => tx.select().from(profiles).where(eq(profiles.id, ayu.id)));
    expect(seenByDodi).toEqual([]);
  });

  it("aturan 4: hanya pemilik rekaman yang memasukkan rekamannya, dan hanya bila ia editor atau owner", async () => {
    // Bima (editor) tidak bisa memasukkan rekaman Citra, tetapi bisa memasukkan rekamannya sendiri.
    expect(await failure(withUser(url, bima.id, (tx) => tx.insert(brainRecordings).values({ brainId: collective, recordingId: citraRec, addedBy: bima.id })))).toMatch(
      /row-level security/,
    );
    await withUser(url, bima.id, (tx) => tx.insert(brainRecordings).values({ brainId: collective, recordingId: bimaRec, addedBy: bima.id }));
    // Citra (viewer) tidak bisa memasukkan rekamannya sendiri.
    expect(await failure(withUser(url, citra.id, (tx) => tx.insert(brainRecordings).values({ brainId: collective, recordingId: citraRec, addedBy: citra.id })))).toMatch(
      /row-level security/,
    );
    // Dodi tidak bisa memasukkan rekamannya ke Collective Brain yang bukan miliknya.
    const dodiRec = await withUser(url, dodi.id, async (tx) => {
      const [r] = await tx.insert(recordings).values({ ownerId: dodi.id, title: "Rekaman Dodi", source: "uploaded" }).returning({ id: recordings.id });
      return r.id;
    });
    expect(await failure(withUser(url, dodi.id, (tx) => tx.insert(brainRecordings).values({ brainId: collective, recordingId: dodiRec, addedBy: dodi.id })))).toMatch(
      /row-level security/,
    );
  });

  it("aturan 7: anggota hanya melihat summary versi Collective Brain, dan summary brain disusun dari versi itu", async () => {
    const seen = await withUser(url, bima.id, (tx) => tx.select().from(summaries).where(eq(summaries.recordingId, ayuRec)));
    expect(seen.map((s) => (s.layers as { inti: string }).inti)).toEqual(["versi tim"]);
    // Bima (editor) bisa menulis summary versi brain untuk rekaman Ayu yang ada di brain itu, tetapi tidak untuk Main Brain Ayu.
    expect(await failure(withUser(url, bima.id, (tx) => tx.insert(summaries).values({ recordingId: ayuRec, brainId: ayuMain, layers: {}, model: "uji" })))).toMatch(
      /row-level security/,
    );
    const source = await loadBrainSource(url, bima.id, collective);
    expect(source?.recordings.map((r) => r.layers.inti)).toEqual(["versi tim"]);
    expect(source?.prefs).toEqual({ detail: "sedang", fokus: "", dikuasai: "" });
  });

  it("aturan 5: mengeluarkan rekaman menghapus summary, konsep, dan summary brain yang memuatnya", async () => {
    await withUser(url, bima.id, async (tx) => {
      const [c] = await tx.insert(concepts).values({ brainId: collective, name: "Anggaran" }).returning({ id: concepts.id });
      await tx.insert(conceptRecordings).values({ conceptId: c.id, recordingId: ayuRec });
      await tx.insert(brainSummaries).values({ brainId: collective, status: "done", layers: { inti: "x" }, recordingIds: [ayuRec] });
    });
    // Rekaman yang tidak ada di brain itu tidak bisa "dikeluarkan" (dan konsep brain itu tidak disentuh).
    const notThere = await withUser(url, bima.id, async (tx) => (await tx.execute(sql`select remove_recording_from_brain(${bimaRec}, ${ayuPrivate}) as ok`)).rows[0]);
    expect(notThere).toEqual({ ok: false });
    // Viewer tidak bisa mengeluarkan rekaman orang lain.
    const denied = await withUser(url, citra.id, async (tx) => (await tx.execute(sql`select remove_recording_from_brain(${ayuRec}, ${collective}) as ok`)).rows[0]);
    expect(denied).toEqual({ ok: false });
    // Pemilik rekaman (Ayu) mengeluarkannya.
    const done = await withUser(url, ayu.id, async (tx) => (await tx.execute(sql`select remove_recording_from_brain(${ayuRec}, ${collective}) as ok`)).rows[0]);
    expect(done).toEqual({ ok: true });
    const db = neon(url);
    const [left] = await db`select
      (select count(*) from summaries where brain_id = ${collective} and recording_id = ${ayuRec}) as summaries,
      (select count(*) from concepts where brain_id = ${collective}) as concepts,
      (select count(*) from brain_summaries where brain_id = ${collective}) as brain_summaries,
      (select count(*) from summaries where brain_id = ${ayuMain} and recording_id = ${ayuRec}) as pribadi`;
    expect(left).toEqual({ summaries: "0", concepts: "0", brain_summaries: "0", pribadi: "1" });
    // Rekaman itu tidak lagi terlihat anggota.
    expect(await withUser(url, bima.id, (tx) => tx.select().from(recordings).where(eq(recordings.id, ayuRec)))).toEqual([]);
    // Sejak bagian 30, pemilik rekaman boleh mengeluarkannya dari Main Brain, tetapi anggota lain tidak; summary
    // dasarnya tetap ada.
    const byMember = await withUser(url, bima.id, async (tx) => (await tx.execute(sql`select remove_recording_from_brain(${ayuRec}, ${ayuMain}) as ok`)).rows[0]);
    expect(byMember).toEqual({ ok: false });
    const main = await withUser(url, ayu.id, async (tx) => (await tx.execute(sql`select remove_recording_from_brain(${ayuRec}, ${ayuMain}) as ok`)).rows[0]);
    expect(main).toEqual({ ok: true });
    const [base] = await db`select count(*) as n from summaries where brain_id = ${ayuMain} and recording_id = ${ayuRec}`;
    expect(base).toEqual({ n: "1" });
  });

  it("anggota bisa keluar sendiri, dan tidak lagi melihat brain itu", async () => {
    await withUser(url, citra.id, (tx) => tx.delete(brainMembers).where(and(eq(brainMembers.brainId, collective), eq(brainMembers.userId, citra.id))));
    expect(await withUser(url, citra.id, (tx) => tx.select().from(brains).where(eq(brains.id, collective)))).toEqual([]);
  });
});
