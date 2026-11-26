import { neon } from "@neondatabase/serverless";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { hashInviteToken, newInviteToken } from "@/lib/brains/invites";
import { withUser } from "@/lib/db/client";
import { brainInvites, brainRecordings, brains, mapEdits, recordings } from "@/lib/db/schema";
import type { MindMapDoc } from "@/lib/maps/edit-doc";
import {
  acquireMapLock,
  getMapEdit,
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

describe.skipIf(!url)("suntingan peta", { timeout: 120_000 }, () => {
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

  it("menghapus rekaman menghapus suntingannya", async () => {
    await withUser(url, ayu.id, (tx) => tx.delete(recordings).where(eq(recordings.id, main.recordingId)));
    const db = neon(url);
    const [left] = await db`select count(*) as n from map_edits where recording_id = ${main.recordingId}`;
    expect(left).toEqual({ n: "0" });
    expect(await withUser(url, ayu.id, (tx) => tx.select().from(mapEdits).where(eq(mapEdits.recordingId, main.recordingId)))).toEqual([]);
  });
});
