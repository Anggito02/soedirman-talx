import { sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser, type UserTransaction } from "@/lib/db/client";
import { parseMapDoc, type ConceptDoc, type MapKind, type MindMapDoc, type ParsedMapDoc } from "./edit-doc";

/**
 * Penyimpanan suntingan peta (docs/PLAN.md bagian 35, potongan 1). Hanya untuk kode server; semua kueri lewat
 * `withUser`/`readAsUser`, jadi Row Level Security tabel `map_edits` dan `map_edit_versions` berlaku.
 *
 * Aturan kunci:
 * - hanya satu orang memegang kunci; kunci berlaku LOCK_MINUTES menit dan diperpanjang selama halaman terbuka;
 * - setiap simpan mensyaratkan kunci masih dipegang dan `version` sama dengan yang dibaca penyunting;
 * - pemilik Collective Brain bisa mengambil alih kunci, yang juga menaikkan `version`, jadi simpan dari penyunting
 *   lama pasti ditolak.
 */

export const LOCK_MINUTES = 2;
export const MAX_VERSIONS = 10;

export interface MapTarget {
  recordingId: string;
  brainId: string;
  kind: MapKind;
}

export type MapEdit = ParsedMapDoc & {
  id: string;
  version: number;
  sourceHash: string | null;
  editedBy: string | null;
  editedAt: string | null;
  /** Nama pemegang kunci yang masih berlaku; `null` bila tidak dikunci. */
  lockedBy: string | null;
  lockedByMe: boolean;
};

export type LockResult =
  | { ok: true; edit: MapEdit }
  | { ok: false; reason: "locked"; lockedBy: string | null }
  | { ok: false; reason: "forbidden" };

export type SaveResult = { ok: true; version: number } | { ok: false; reason: "lock" | "version" | "invalid" | "forbidden" };

const editRow = z.object({
  id: z.string(),
  doc: z.unknown(),
  version: z.number(),
  source_hash: z.string().nullable(),
  edited_by: z.string().nullable(),
  edited_at: z.coerce.date().nullable(),
  locked_by: z.string().nullable(),
  locked_by_name: z.string().nullable(),
  locked_by_me: z.boolean(),
  live: z.boolean(),
});

function toEdit(kind: MapKind, row: z.infer<typeof editRow>): MapEdit | null {
  const parsed = parseMapDoc(kind, row.doc);
  if (!parsed.ok) return null;
  const locked = row.live && row.locked_by !== null;
  // Kedua cabang sengaja sama: tiap cabang menyempitkan pasangan `kind`/`doc`, sehingga hasilnya `ParsedMapDoc` tanpa
  // cast dan tanpa ikut membawa `ok`.
  const typed: ParsedMapDoc = parsed.kind === "mindmap" ? { kind: parsed.kind, doc: parsed.doc } : { kind: parsed.kind, doc: parsed.doc };
  return {
    ...typed,
    id: row.id,
    version: row.version,
    sourceHash: row.source_hash,
    editedBy: row.edited_by,
    editedAt: row.edited_at?.toISOString() ?? null,
    lockedBy: locked ? (row.locked_by_name ?? "") : null,
    lockedByMe: locked && row.locked_by_me,
  };
}

const selectEdit = (target: MapTarget, lock: "for update" | "") => sql`
  select e.id, e.doc, e.version, e.source_hash, ep.name as edited_by, e.edited_at, e.locked_by,
         lp.name as locked_by_name,
         coalesce(e.locked_by = current_setting('app.user_id', true), false) as locked_by_me,
         coalesce(e.lock_expires_at > now(), false) as live
  from map_edits e
  left join profiles ep on ep.id = e.edited_by
  left join profiles lp on lp.id = e.locked_by
  where e.recording_id = ${target.recordingId} and e.brain_id = ${target.brainId} and e.kind = ${target.kind}
  ${lock === "for update" ? sql`for update of e` : sql``}`;

async function readLocked(tx: UserTransaction, target: MapTarget) {
  const result = await tx.execute(selectEdit(target, "for update"));
  const row = editRow.safeParse(result.rows[0]);
  return row.success ? row.data : null;
}

/** Salinan dokumen saat sesi menyunting dimulai; salinan ke-11 membuang yang paling lama. */
async function snapshot(tx: UserTransaction, editId: string, doc: unknown, version: number) {
  await tx.execute(sql`
    insert into map_edit_versions (edit_id, doc, version, saved_by)
    values (${editId}, ${JSON.stringify(doc)}::jsonb, ${version}, current_setting('app.user_id', true))`);
  await tx.execute(sql`
    delete from map_edit_versions where edit_id = ${editId} and id not in (
      select id from map_edit_versions where edit_id = ${editId} order by saved_at desc, id desc limit ${MAX_VERSIONS})`);
}

const isRlsError = (cause: unknown) => {
  for (let e = cause; e instanceof Error; e = e.cause) if (/row-level security/i.test(e.message)) return true;
  return false;
};

/** Pelanggaran CHECK (23514), mis. dokumen melewati batas ukuran di database (docs/PLAN.md bagian 36). */
const isCheckViolation = (cause: unknown) => {
  for (let e = cause; e instanceof Error; e = e.cause) {
    if ((e as Error & { code?: unknown }).code === "23514" || /violates check constraint/i.test(e.message)) return true;
  }
  return false;
};

/**
 * Suntingan terbaru untuk dibaca (pemilik, anggota tim, atau link berbagi lewat jalurnya sendiri); `null` bila belum
 * pernah disimpan. Baris yang dibuat saat penyunting dibuka tanpa perubahan tidak membawa dokumennya ke sini.
 */
export async function getMapEdit(databaseUrl: string, userId: string, target: MapTarget): Promise<MapEdit | null> {
  const rows = await readAsUser(databaseUrl, userId, (q) => q`
    select e.id, case when e.edited_at is not null then e.doc end as doc, e.version, e.source_hash, ep.name as edited_by, e.edited_at, e.locked_by,
           lp.name as locked_by_name,
           coalesce(e.locked_by = ${userId}, false) as locked_by_me,
           coalesce(e.lock_expires_at > now(), false) as live
    from map_edits e
    left join profiles ep on ep.id = e.edited_by
    left join profiles lp on lp.id = e.locked_by
    where e.recording_id = ${target.recordingId} and e.brain_id = ${target.brainId} and e.kind = ${target.kind}`);
  const row = editRow.safeParse(rows[0]);
  return row.success ? toEdit(target.kind, row.data) : null;
}

/**
 * Memulai (atau melanjutkan) sesi menyunting. Bila belum ada suntingan, baris dibuat dari dokumen AI `initial`. Kunci
 * berhasil hanya bila tidak dipegang orang lain yang masih aktif; baris dikunci `for update`, dan pembuatan baris
 * bersamaan diselesaikan oleh indeks unik, jadi dua penyunting tidak pernah sama-sama berhasil.
 */
export async function acquireMapLock(
  databaseUrl: string,
  userId: string,
  target: MapTarget,
  initial: { doc: unknown; sourceHash: string | null },
): Promise<LockResult> {
  const parsed = parseMapDoc(target.kind, initial.doc);
  if (!parsed.ok) return { ok: false, reason: "forbidden" };
  try {
    return await withUser(databaseUrl, userId, async (tx): Promise<LockResult> => {
      let row = await readLocked(tx, target);
      if (!row) {
        const inserted = await tx.execute(sql`
          insert into map_edits (recording_id, brain_id, kind, doc, version, source_hash, locked_by, lock_expires_at)
          values (${target.recordingId}, ${target.brainId}, ${target.kind}, ${JSON.stringify(parsed.doc)}::jsonb, 1,
                  ${initial.sourceHash}, ${userId}, now() + make_interval(mins => ${LOCK_MINUTES}))
          on conflict (recording_id, brain_id, kind) do nothing
          returning id`);
        row = await readLocked(tx, target);
        if (!row) return { ok: false, reason: "forbidden" };
        if (inserted.rows.length > 0) {
          const edit = toEdit(target.kind, row);
          return edit ? { ok: true, edit } : { ok: false, reason: "forbidden" };
        }
      }
      if (row.live && row.locked_by !== null && !row.locked_by_me) return { ok: false, reason: "locked", lockedBy: row.locked_by_name };
      const continuing = row.live && row.locked_by_me;
      // Baris tanpa suntingan (dibuka tanpa perubahan, atau dikembalikan ke versi AI) mengikuti versi AI terbaru, bukan
      // versi AI saat baris dibuat (docs/PLAN.md bagian 36). Sesi yang sedang berjalan tidak diganggu.
      const refresh = !continuing && row.edited_at === null;
      await tx.execute(sql`
        update map_edits set locked_by = ${userId}, lock_expires_at = now() + make_interval(mins => ${LOCK_MINUTES})
          ${refresh ? sql`, doc = ${JSON.stringify(parsed.doc)}::jsonb, source_hash = ${initial.sourceHash}` : sql``}
        where id = ${row.id}`);
      if (!continuing && row.edited_at !== null) await snapshot(tx, row.id, row.doc, row.version);
      const current = refresh ? { ...row, doc: parsed.doc, source_hash: initial.sourceHash } : row;
      const edit = toEdit(target.kind, { ...current, locked_by: userId, locked_by_me: true, live: true });
      return edit ? { ok: true, edit } : { ok: false, reason: "forbidden" };
    });
  } catch (cause) {
    if (isRlsError(cause)) return { ok: false, reason: "forbidden" };
    throw cause;
  }
}

/** Memperpanjang kunci yang masih dipegang; `false` bila kunci sudah lepas atau diambil alih. */
export async function renewMapLock(databaseUrl: string, userId: string, target: MapTarget): Promise<boolean> {
  const rows = await withUser(databaseUrl, userId, async (tx) =>
    (
      await tx.execute(sql`
        update map_edits set lock_expires_at = now() + make_interval(mins => ${LOCK_MINUTES})
        where recording_id = ${target.recordingId} and brain_id = ${target.brainId} and kind = ${target.kind}
          and locked_by = ${userId} and lock_expires_at > now()
        returning id`)
    ).rows,
  );
  return rows.length === 1;
}

/** Melepas kunci milik sendiri (selesai menyunting atau tab ditutup). */
export async function releaseMapLock(databaseUrl: string, userId: string, target: MapTarget): Promise<void> {
  await withUser(databaseUrl, userId, (tx) =>
    tx.execute(sql`
      update map_edits set locked_by = null, lock_expires_at = null
      where recording_id = ${target.recordingId} and brain_id = ${target.brainId} and kind = ${target.kind}
        and locked_by = ${userId}`),
  );
}

/**
 * Menyimpan dokumen. Berhasil hanya bila kunci masih dipegang pemanggil **dan** `baseVersion` sama dengan versi di
 * database; kalau tidak, tidak ada yang ditulis dan alasannya dikembalikan. Simpan juga memperpanjang kunci.
 *
 * `asli`: dokumen sama dengan versi AI saat ini (mis. "Kembalikan ke versi AI"), jadi tidak dianggap suntingan. Nilai
 * ini ditentukan server lewat segel versi AI (`ai-seal.ts`, docs/PLAN.md bagian 38), bukan tanda dari browser:
 * `edited_at` dan `edited_by` dikosongkan, pembaca melihat versi AI, dan peta brain memakai konsep ekstraksi
 * (docs/PLAN.md bagian 36).
 */
export async function saveMapEdit(
  databaseUrl: string,
  userId: string,
  target: MapTarget,
  input: { doc: unknown; baseVersion: number; sourceHash?: string; asli?: boolean },
): Promise<SaveResult> {
  const parsed = parseMapDoc(target.kind, input.doc);
  if (!parsed.ok) return { ok: false, reason: "invalid" };
  try {
    return await withUser(databaseUrl, userId, async (tx): Promise<SaveResult> => {
      if (input.asli) {
        // Kembali ke versi AI: suntingan yang tersimpan sejak sesi ini dimulai disalin ke Riwayat dulu, supaya tetap bisa
        // dipulihkan (docs/PLAN.md bagian 38). Versi yang sudah ada salinannya (mis. dari awal sesi) tidak disalin lagi.
        const current = await readLocked(tx, target);
        if (current && current.live && current.locked_by_me && current.version === input.baseVersion && current.edited_at !== null) {
          const copied = await tx.execute(sql`
            select 1 from map_edit_versions where edit_id = ${current.id} and version = ${current.version} limit 1`);
          if (copied.rows.length === 0) await snapshot(tx, current.id, current.doc, current.version);
        }
      }
      const updated = await tx.execute(sql`
        update map_edits
        set doc = ${JSON.stringify(parsed.doc)}::jsonb, version = version + 1,
            edited_by = ${input.asli ? null : userId}, edited_at = ${input.asli ? sql`null` : sql`now()`},
            source_hash = coalesce(${input.sourceHash ?? null}, source_hash),
            lock_expires_at = now() + make_interval(mins => ${LOCK_MINUTES})
        where recording_id = ${target.recordingId} and brain_id = ${target.brainId} and kind = ${target.kind}
          and locked_by = ${userId} and lock_expires_at > now() and version = ${input.baseVersion}
        returning version`);
      const row = z.object({ version: z.number() }).safeParse(updated.rows[0]);
      if (row.success) return { ok: true, version: row.data.version };
      const current = await readLocked(tx, target);
      if (!current) return { ok: false, reason: "forbidden" };
      if (!(current.live && current.locked_by_me)) return { ok: false, reason: "lock" };
      return { ok: false, reason: "version" };
    });
  } catch (cause) {
    if (isRlsError(cause)) return { ok: false, reason: "forbidden" };
    if (isCheckViolation(cause)) return { ok: false, reason: "invalid" };
    throw cause;
  }
}

/**
 * Pemilik Collective Brain mengambil alih kunci versi tim. `version` ikut naik, jadi simpan dari penyunting
 * sebelumnya (yang masih memegang versi lama) pasti ditolak.
 */
export async function takeOverMapLock(databaseUrl: string, userId: string, target: MapTarget): Promise<LockResult> {
  try {
    return await withUser(databaseUrl, userId, async (tx): Promise<LockResult> => {
      const row = await readLocked(tx, target);
      if (!row) return { ok: false, reason: "forbidden" };
      const taken = await tx.execute(sql`
        update map_edits
        set locked_by = ${userId}, lock_expires_at = now() + make_interval(mins => ${LOCK_MINUTES}), version = version + 1
        where id = ${row.id} and is_brain_owner(brain_id)
          and exists (select 1 from brains b where b.id = brain_id and b.type = 'collective')
        returning version`);
      const version = z.object({ version: z.number() }).safeParse(taken.rows[0]);
      if (!version.success) return { ok: false, reason: "forbidden" };
      await snapshot(tx, row.id, row.doc, row.version);
      const edit = toEdit(target.kind, { ...row, version: version.data.version, locked_by: userId, locked_by_me: true, live: true });
      return edit ? { ok: true, edit } : { ok: false, reason: "forbidden" };
    });
  } catch (cause) {
    if (isRlsError(cause)) return { ok: false, reason: "forbidden" };
    throw cause;
  }
}

export interface MapEditVersion {
  id: string;
  version: number;
  savedBy: string | null;
  savedAt: string;
}

/**
 * Waktu summary sumber versi AI peta disusun (ISO), atau `null` bila summary tidak ada atau tidak terbaca pengguna.
 * Dipakai untuk memeriksa segel versi AI (`src/lib/maps/ai-seal.ts`).
 */
export async function currentSummaryAt(databaseUrl: string, userId: string, target: MapTarget): Promise<string | null> {
  const rows = await readAsUser(databaseUrl, userId, (q) => q`
    select created_at from summaries where recording_id = ${target.recordingId} and brain_id = ${target.brainId}`);
  const row = z.object({ created_at: z.coerce.date() }).safeParse(rows[0]);
  return row.success ? row.data.created_at.toISOString() : null;
}

/** Riwayat suntingan, terbaru dulu (paling banyak MAX_VERSIONS). */
export async function listMapEditVersions(databaseUrl: string, userId: string, target: MapTarget): Promise<MapEditVersion[]> {
  const rows = await readAsUser(databaseUrl, userId, (q) => q`
    select v.id, v.version, p.name as saved_by, v.saved_at
    from map_edit_versions v
    join map_edits e on e.id = v.edit_id
    left join profiles p on p.id = v.saved_by
    where e.recording_id = ${target.recordingId} and e.brain_id = ${target.brainId} and e.kind = ${target.kind}
    order by v.saved_at desc, v.id desc`);
  return z
    .array(z.object({ id: z.string(), version: z.number(), saved_by: z.string().nullable(), saved_at: z.coerce.date() }))
    .parse(rows)
    .map((r) => ({ id: r.id, version: r.version, savedBy: r.saved_by, savedAt: r.saved_at.toISOString() }));
}

/** Dokumen sebuah versi riwayat, untuk dibuka atau dipulihkan lewat `saveMapEdit`. */
export async function getMapEditVersionDoc(
  databaseUrl: string,
  userId: string,
  target: MapTarget,
  versionId: string,
): Promise<MindMapDoc | ConceptDoc | null> {
  const rows = await readAsUser(databaseUrl, userId, (q) => q`
    select v.doc from map_edit_versions v join map_edits e on e.id = v.edit_id
    where v.id = ${versionId} and e.recording_id = ${target.recordingId} and e.brain_id = ${target.brainId}
      and e.kind = ${target.kind}`);
  const row = z.object({ doc: z.unknown() }).safeParse(rows[0]);
  if (!row.success) return null;
  const parsed = parseMapDoc(target.kind, row.data.doc);
  return parsed.ok ? parsed.doc : null;
}
