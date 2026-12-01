import { neon } from "@neondatabase/serverless";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { hashInviteToken, newInviteToken } from "@/lib/brains/invites";
import { callAsAnonymous, withUser } from "@/lib/db/client";
import { brainInvites, brainRecordings, brains, recordings, shareLinks, summaries, transcriptSegments } from "@/lib/db/schema";
import {
  countShareLinks,
  createShareLink,
  getShareContext,
  getShareLinkToken,
  listShareLinks,
  openShareLink,
  purgeShareLinks,
  revokeShareLink,
  ShareError,
} from "@/lib/share/store";
import { importShareTokenKey, newShareTokenKey } from "@/lib/share/token-crypto";
import { acquireMapLock, releaseMapLock, saveMapEdit } from "@/lib/maps/edit-store";

/**
 * Link berbagi publik (docs/PLAN.md bagian 27, aturan 9 bagian 6) terhadap Neon sungguhan. Ayu pemilik rekaman dan
 * Collective Brain, Bima editor, Citra viewer, Dodi orang luar. Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `share-${Date.now()}`;
const ayu = { id: `${run}-ayu`, name: "Ayu" };
const bima = { id: `${run}-bima`, name: "Bima" };
const citra = { id: `${run}-citra`, name: "Citra" };
const dodi = { id: `${run}-dodi`, name: "Dodi" };

const layers = (inti: string) => ({
  inti,
  poinKunci: [{ teks: "Pembicara 1 mengusulkan jadwal", sumber: [0] }],
  tindakLanjut: [],
  topik: [{ judul: "Jadwal", isi: "Ayu Lestari setuju. Rapat berikutnya Senin.", sumber: [0] }],
  peta: { konsep: [], hubungan: [] },
});

const statusOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 0,
    (e: unknown) => (e instanceof ShareError ? e.status : -1),
  );

describe.skipIf(!url)("link berbagi", { timeout: 120_000 }, () => {
  let collective = "";
  let rec = "";
  let other = "";
  // Kunci uji sendiri; kunci aplikasi di `.env.local` tidak dipakai.
  let key: CryptoKey | null = null;

  beforeAll(async () => {
    key = await importShareTokenKey(newShareTokenKey());
    const [a] = await Promise.all([ensureAccount(url, ayu), ensureAccount(url, bima), ensureAccount(url, citra), ensureAccount(url, dodi)]);
    const editorToken = newInviteToken();
    const viewerToken = newInviteToken();
    ({ collective, rec, other } = await withUser(url, ayu.id, async (tx) => {
      const [c] = await tx
        .insert(brains)
        .values({ type: "collective", ownerId: ayu.id, workspaceId: a.workspace.id, name: "Tim Desa" })
        .returning({ id: brains.id });
      const [r] = await tx
        .insert(recordings)
        .values({ ownerId: ayu.id, title: "Rapat Ayu Lestari", source: "uploaded", status: "done" })
        .returning({ id: recordings.id });
      const [o] = await tx
        .insert(recordings)
        .values({ ownerId: ayu.id, title: "Belum selesai", source: "uploaded" })
        .returning({ id: recordings.id });
      await tx.insert(brainRecordings).values([
        { brainId: a.mainBrain.id, recordingId: r.id, addedBy: ayu.id },
        { brainId: c.id, recordingId: r.id, addedBy: ayu.id },
        { brainId: a.mainBrain.id, recordingId: o.id, addedBy: ayu.id },
      ]);
      await tx.insert(transcriptSegments).values({ recordingId: r.id, seq: 0, chunkSeq: 0, startMs: 0, endMs: 1000, text: "halo", speaker: 0 });
      await tx.execute(sql`insert into recording_speakers (recording_id, speaker, name) values (${r.id}, 0, 'Ayu Lestari')`);
      await tx.insert(summaries).values([
        { recordingId: r.id, brainId: a.mainBrain.id, layers: layers("versi dasar"), model: "uji" },
        { recordingId: r.id, brainId: c.id, layers: layers("versi tim"), model: "uji" },
      ]);
      await tx.insert(brainInvites).values([
        { brainId: c.id, tokenHash: await hashInviteToken(editorToken), role: "editor", createdBy: ayu.id, expiresAt: new Date(Date.now() + 600_000) },
        { brainId: c.id, tokenHash: await hashInviteToken(viewerToken), role: "viewer", createdBy: ayu.id, expiresAt: new Date(Date.now() + 600_000) },
      ]);
      return { collective: c.id, rec: r.id, other: o.id };
    }));
    const accept = (userId: string, token: string) =>
      withUser(url, userId, (tx) => tx.execute(sql`select accept_brain_invite(${token})`));
    await accept(bima.id, editorToken);
    await accept(citra.id, viewerToken);
  }, 120_000);

  afterAll(async () => {
    const db = neon(url);
    await db`delete from profiles where id in (${ayu.id}, ${bima.id}, ${citra.id}, ${dodi.id})`;
  });

  it("pemilik membagikan summary dasar; penerima membuka salinannya tanpa login", async () => {
    const link = await createShareLink(url, ayu.id, { recordingId: rec, brainId: null, duration: "1h", anonymize: false }, key);
    const opened = await openShareLink(url, link.token);
    expect(opened?.snapshot.layers.inti).toBe("versi dasar");
    expect(opened?.snapshot.brainName).toBeNull();
    // Label pembicara diganti nama yang diberikan pemilik.
    expect(opened?.snapshot.layers.poinKunci[0].teks).toBe("Ayu Lestari mengusulkan jadwal");
    // Token salah, atau bentuknya salah, tidak membuka apa pun.
    expect(await openShareLink(url, newInviteToken())).toBeNull();
    expect(await openShareLink(url, "bukan-token")).toBeNull();
    // Setiap pembukaan dihitung.
    await openShareLink(url, link.token);
    const [item] = (await listShareLinks(url, ayu.id, rec)).filter((l) => l.id === link.id);
    expect(item.viewCount).toBe(2);
  });

  it("samarkan nama: nama pembicara diganti label di judul dan teks", async () => {
    const link = await createShareLink(url, ayu.id, { recordingId: rec, brainId: null, duration: "1h", anonymize: true }, key);
    const opened = await openShareLink(url, link.token);
    const text = JSON.stringify(opened?.snapshot);
    expect(text).not.toContain("Ayu Lestari");
    expect(opened?.snapshot.title).toBe("Rapat Pembicara 1");
    expect(opened?.snapshot.layers.topik[0].isi).toBe("Pembicara 1 setuju. Rapat berikutnya Senin.");
  });

  it("link berbagi menampilkan suntingan mind map terbaru, dengan nama tersamar bila dipilih (bagian 35)", async () => {
    const plain = await createShareLink(url, ayu.id, { recordingId: rec, brainId: null, duration: "1h", anonymize: false }, key);
    const masked = await createShareLink(url, ayu.id, { recordingId: rec, brainId: null, duration: "1h", anonymize: true }, key);
    expect((await openShareLink(url, plain.token))?.edits).toEqual({ mindMap: null, concept: null });
    // Suntingan dibuat setelah link dibuat: link lama tetap menampilkannya.
    const ayuMain = (await ensureAccount(url, ayu)).mainBrain.id;
    const target = { recordingId: rec, brainId: ayuMain, kind: "mindmap" as const };
    const doc = (text: string) => ({ center: "Rapat", form: "dasar" as const, branches: [{ id: "a", text, ms: null, origin: "user" as const, children: [] }] });
    const lock = await acquireMapLock(url, ayu.id, target, { doc: doc("awal"), sourceHash: null });
    if (!lock.ok) throw new Error("kunci gagal");
    await saveMapEdit(url, ayu.id, target, { doc: doc("Ayu Lestari memimpin rapat"), baseVersion: lock.edit.version });
    await releaseMapLock(url, ayu.id, target);
    const shown = await openShareLink(url, plain.token);
    expect(shown?.edits.mindMap?.doc.branches[0].text).toBe("Ayu Lestari memimpin rapat");
    expect(shown?.edits.mindMap?.at).toBeTruthy();
    const hidden = await openShareLink(url, masked.token);
    expect(hidden?.edits.mindMap?.doc.branches[0].text).toBe("Pembicara 1 memimpin rapat");
    expect(JSON.stringify(hidden)).not.toContain("Ayu Lestari");
    // Link versi tim tidak menampilkan suntingan versi dasar.
    const team = await createShareLink(url, ayu.id, { recordingId: rec, brainId: collective, duration: "1h", anonymize: false }, key);
    expect((await openShareLink(url, team.token))?.edits.mindMap).toBeNull();
  });

  it("hanya pemilik rekaman untuk summary dasar; versi brain oleh editor Collective Brain", async () => {
    expect(await statusOf(createShareLink(url, bima.id, { recordingId: rec, brainId: null, duration: "1h", anonymize: false }, key))).toBe(403);
    expect(await statusOf(createShareLink(url, dodi.id, { recordingId: rec, brainId: null, duration: "1h", anonymize: false }, key))).toBe(404);
    // Viewer tidak boleh membagikan, editor boleh.
    expect(await statusOf(createShareLink(url, citra.id, { recordingId: rec, brainId: collective, duration: "1h", anonymize: false }, key))).toBe(403);
    const link = await createShareLink(url, bima.id, { recordingId: rec, brainId: collective, duration: "1h", anonymize: false }, key);
    const opened = await openShareLink(url, link.token);
    expect(opened?.snapshot.layers.inti).toBe("versi tim");
    expect(opened?.snapshot.brainName).toBe("Tim Desa");
    // Rekaman yang belum selesai diproses tidak bisa dibagikan.
    expect(await statusOf(createShareLink(url, ayu.id, { recordingId: other, brainId: null, duration: "1h", anonymize: false }, key))).toBe(409);
  });

  it("menulis langsung tetap dijaga Row Level Security", async () => {
    const insert = (userId: string, brainId: string | null) =>
      withUser(url, userId, (tx) =>
        tx.insert(shareLinks).values({
          recordingId: rec,
          brainId,
          createdBy: userId,
          tokenHash: "a".repeat(64),
          snapshot: {},
          expiresAt: new Date(Date.now() + 60_000),
        }),
      ).then(
        () => "ok",
        () => "ditolak",
      );
    expect(await insert(bima.id, null)).toBe("ditolak");
    expect(await insert(citra.id, collective)).toBe("ditolak");
    expect(await insert(dodi.id, collective)).toBe("ditolak");
    // Lebih dari 30 hari ditolak database.
    const tooLong = await withUser(url, ayu.id, (tx) =>
      tx.insert(shareLinks).values({ recordingId: rec, createdBy: ayu.id, tokenHash: "b".repeat(64), snapshot: {}, expiresAt: new Date(Date.now() + 31 * 86_400_000) }),
    ).then(
      () => "ok",
      () => "ditolak",
    );
    expect(tooLong).toBe("ditolak");
    // `created_at` di masa depan tidak bisa dipakai untuk memperpanjang batas 30 hari, dan `created_at` palsu ditolak.
    const backdated = (createdAt: Date, expiresAt: Date, hash: string) =>
      withUser(url, ayu.id, (tx) =>
        tx.insert(shareLinks).values({ recordingId: rec, createdBy: ayu.id, tokenHash: hash.repeat(64), snapshot: {}, createdAt, expiresAt }),
      ).then(
        () => "ok",
        () => "ditolak",
      );
    expect(await backdated(new Date(Date.now() + 365 * 86_400_000), new Date(Date.now() + 380 * 86_400_000), "c")).toBe("ditolak");
    expect(await backdated(new Date(Date.now() - 3 * 86_400_000), new Date(Date.now() - 2 * 86_400_000), "d")).toBe("ditolak");
    // Selain mencabut, kolom lain tidak bisa diubah (mis. memperpanjang masa berlaku).
    const extend = await withUser(url, ayu.id, (tx) =>
      tx.update(shareLinks).set({ expiresAt: new Date(Date.now() + 86_400_000) }).where(eq(shareLinks.recordingId, rec)),
    ).then(
      () => "ok",
      () => "ditolak",
    );
    expect(extend).toBe("ditolak");
    // Tanpa identitas, tabelnya tidak terbaca sama sekali.
    const anon = await callAsAnonymous(url, (q) => q`select count(*)::int as n from share_links`);
    expect(anon[0]).toEqual({ n: 0 });
  });

  it("siapa melihat dan mencabut: pembuat, pemilik rekaman, pemilik brain", async () => {
    const link = await createShareLink(url, bima.id, { recordingId: rec, brainId: collective, duration: "24h", anonymize: false }, key);
    const ids = async (userId: string) => (await listShareLinks(url, userId, rec)).map((l) => l.id);
    expect(await ids(ayu.id)).toContain(link.id);
    expect(await ids(bima.id)).toContain(link.id);
    expect(await ids(citra.id)).toEqual([]);
    expect(await ids(dodi.id)).toEqual([]);
    // Bima tidak melihat link summary dasar milik Ayu.
    expect((await listShareLinks(url, bima.id, rec)).every((l) => l.brainId === collective)).toBe(true);
    expect(await revokeShareLink(url, citra.id, link.id)).toBe(false);
    expect(await revokeShareLink(url, dodi.id, link.id)).toBe(false);
    expect(await revokeShareLink(url, ayu.id, link.id)).toBe(true);
    expect(await revokeShareLink(url, ayu.id, link.id)).toBe(false);
  });

  it("menyalin lagi: hanya yang melihat link, selama link berlaku, dengan kunci yang sama", async () => {
    const link = await createShareLink(url, bima.id, { recordingId: rec, brainId: collective, duration: "1h", anonymize: false }, key);
    // Pembuat dan pemilik rekaman (yang juga pemilik brain) mendapat token yang sama dengan saat dibuat.
    expect((await getShareLinkToken(url, bima.id, link.id, key))?.token).toBe(link.token);
    expect((await getShareLinkToken(url, ayu.id, link.id, key))?.token).toBe(link.token);
    // Viewer dan orang luar tidak.
    expect(await getShareLinkToken(url, citra.id, link.id, key)).toBeNull();
    expect(await getShareLinkToken(url, dodi.id, link.id, key)).toBeNull();
    // Kunci lain atau tanpa kunci tidak membuka tokennya.
    expect(await getShareLinkToken(url, bima.id, link.id, await importShareTokenKey(newShareTokenKey()))).toBeNull();
    expect(await getShareLinkToken(url, bima.id, link.id, null)).toBeNull();
    // Daftar menandai link yang bisa disalin dan nama pembuat lain, tanpa token.
    const [item] = (await listShareLinks(url, ayu.id, rec)).filter((l) => l.id === link.id);
    expect(item).toMatchObject({ copyable: true, mine: false, creatorName: "Bima" });
    expect(JSON.stringify(item)).not.toContain(link.token);
    expect(await countShareLinks(url, citra.id, rec)).toBe(0);
    expect(await countShareLinks(url, bima.id, rec)).toBeGreaterThanOrEqual(1);
    // Isi terenkripsi tidak bisa dipindah ke link lain: dekripsi memakai id link sebagai data tambahan.
    const second = await createShareLink(url, bima.id, { recordingId: rec, brainId: collective, duration: "1h", anonymize: false }, key);
    await neon(url)`update share_links set token_ciphertext = (select token_ciphertext from share_links where id = ${link.id}) where id = ${second.id}`;
    expect(await getShareLinkToken(url, bima.id, second.id, key)).toBeNull();
    // Setelah dicabut, token tidak bisa diambil lagi.
    await revokeShareLink(url, bima.id, link.id);
    await revokeShareLink(url, bima.id, second.id);
    expect(await getShareLinkToken(url, bima.id, link.id, key)).toBeNull();
  });

  it("halaman Kelola Link: data rekaman hanya bagi yang bisa melihat rekaman", async () => {
    expect(await getShareContext(url, ayu.id, rec)).toEqual({ title: "Rapat Ayu Lestari", done: true, mine: true, hasSummary: true });
    // Editor Collective Brain melihat rekamannya, tapi bukan pemilik.
    expect(await getShareContext(url, bima.id, rec)).toMatchObject({ mine: false, done: true });
    expect(await getShareContext(url, dodi.id, rec)).toBeNull();
    expect(await getShareContext(url, ayu.id, other)).toMatchObject({ done: false, hasSummary: false });
  });

  it("tanpa kunci server, link tidak dibuat", async () => {
    expect(await statusOf(createShareLink(url, ayu.id, { recordingId: rec, brainId: null, duration: "1h", anonymize: false }, null))).toBe(503);
  });

  it("link yang dicabut atau kedaluwarsa tidak terbuka, lalu dibersihkan", async () => {
    const link = await createShareLink(url, ayu.id, { recordingId: rec, brainId: null, duration: "1h", anonymize: false }, key);
    await revokeShareLink(url, ayu.id, link.id);
    expect(await openShareLink(url, link.token)).toBeNull();

    // Pengguna tidak bisa membuat link yang sudah kedaluwarsa, jadi tanggalnya dimundurkan lewat koneksi pemilik tabel.
    const expiredToken = newInviteToken();
    const [expired] = await withUser(url, ayu.id, async (tx) =>
      tx
        .insert(shareLinks)
        .values({
          recordingId: rec,
          createdBy: ayu.id,
          tokenHash: await hashInviteToken(expiredToken),
          snapshot: {},
          expiresAt: new Date(Date.now() + 60_000),
        })
        .returning({ id: shareLinks.id }),
    );
    await neon(url)`update share_links set created_at = now() - interval '3 days', expires_at = now() - interval '2 days' where id = ${expired.id}`;
    expect(await openShareLink(url, expiredToken)).toBeNull();
    expect(await purgeShareLinks(url)).toBeGreaterThanOrEqual(1);
    const left = await withUser(url, ayu.id, (tx) => tx.select({ id: shareLinks.id }).from(shareLinks).where(eq(shareLinks.id, expired.id)));
    expect(left).toEqual([]);
  });

  it("mengeluarkan rekaman dari Collective Brain mematikan link versi brain itu", async () => {
    const link = await createShareLink(url, bima.id, { recordingId: rec, brainId: collective, duration: "1h", anonymize: false }, key);
    const base = await createShareLink(url, ayu.id, { recordingId: rec, brainId: null, duration: "1h", anonymize: false }, key);
    await withUser(url, ayu.id, (tx) => tx.execute(sql`select remove_recording_from_brain(${rec}, ${collective})`));
    expect(await openShareLink(url, link.token)).toBeNull();
    // Link summary dasar tidak terpengaruh, dan ikut mati saat rekamannya dihapus.
    expect(await openShareLink(url, base.token)).not.toBeNull();
    // Keluar dari Main Brain (bagian 30) juga tidak mematikan link summary dasar (bagian 36).
    const ayuMain = (await ensureAccount(url, ayu)).mainBrain.id;
    await withUser(url, ayu.id, (tx) => tx.execute(sql`select remove_recording_from_brain(${rec}, ${ayuMain})`));
    expect(await openShareLink(url, base.token)).not.toBeNull();
    await withUser(url, ayu.id, (tx) => tx.delete(recordings).where(eq(recordings.id, rec)));
    expect(await openShareLink(url, base.token)).toBeNull();
  });
});
