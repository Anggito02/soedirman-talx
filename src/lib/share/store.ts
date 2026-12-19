import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { hashInviteToken, newInviteToken } from "@/lib/brains/invites";
import { callAsAnonymous, readAsUser, withUser } from "@/lib/db/client";
import { shareLinks } from "@/lib/db/schema";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { getBrainVersion, getRecordingContent, getRecordingHeader, listExtractions } from "@/lib/recordings/queries";
import { recordingMapFor } from "@/lib/recordings/recording-map";
import type { CreatedShareLink, ShareLinkItem } from "./api";
import { MAX_ACTIVE_LINKS, SHARE_DURATIONS, SHARE_TOKEN_PATTERN, type ShareDuration } from "./durations";
import { anonymizer, buildShareSnapshot, MAX_SNAPSHOT_CHARS, shareSnapshotSchema, type ShareSnapshot } from "./snapshot";
import { MAP_KINDS, parseMapDoc, type ConceptDoc, type MindMapDoc } from "@/lib/maps/edit-doc";
import { mapMindMapDocText } from "@/lib/maps/mindmap-doc";
import { mapConceptDocText } from "@/lib/maps/concept-doc";
import { decryptShareToken, encryptShareToken } from "./token-crypto";

/**
 * Link berbagi publik (docs/PLAN.md bagian 27). Membuat, mendaftar, dan mencabut berjalan atas nama pengguna lewat
 * Row Level Security; membuka oleh penerima dan pembersihan harian lewat fungsi SECURITY DEFINER.
 */

/** Alasan link tidak bisa dibuat; pesannya bahasa Indonesia dan diterjemahkan di klien. */
export class ShareError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ShareError";
  }
}

export type { ShareLinkItem } from "./api";

const brainRow = z.object({ name: z.string(), type: z.enum(["main", "private", "collective"]) });

/**
 * `tokenKey`: kunci dari `SHARE_TOKEN_KEY` (lihat `token-crypto.ts`). Tanpa kunci, link tidak dibuat, supaya setiap
 * link baru bisa disalin lagi (bagian 31).
 */
export async function createShareLink(
  db: string,
  userId: string,
  input: { recordingId: string; brainId: string | null; duration: ShareDuration; anonymize: boolean },
  tokenKey: CryptoKey | null,
): Promise<CreatedShareLink> {
  if (!tokenKey) throw new ShareError("Link berbagi belum bisa dibuat karena kunci server belum diatur.", 503);
  const recording = await getRecordingHeader(db, userId, input.recordingId);
  if (!recording) throw new ShareError("Rekaman tidak ditemukan.", 404);
  if (recording.status !== "done") throw new ShareError("Rekaman ini belum selesai diproses.", 409);

  const detail = await getRecordingContent(db, userId, input.recordingId);
  let layers: SummaryLayers | null;
  let brainName: string | null = null;
  if (input.brainId === null) {
    // Summary dasar hanya oleh pemilik rekaman (aturan 9); anggota Collective Brain tidak punya versi ini.
    if (!recording.mine) throw new ShareError("Hanya pemilik rekaman yang bisa membagikan summary dasarnya.", 403);
    layers = detail.summary?.layers ?? null;
  } else {
    const rows = await readAsUser(db, userId, (sql) => sql`select name, type from brains where id = ${input.brainId}`);
    const brain = brainRow.safeParse(rows[0]);
    // Hanya versi Collective Brain: versi Private Brain memuat konteks pribadi (aturan 7).
    if (!brain.success || brain.data.type !== "collective") throw new ShareError("Brain tidak ditemukan.", 404);
    brainName = brain.data.name;
    layers = (await getBrainVersion(db, userId, input.recordingId, input.brainId)).summary?.layers ?? null;
  }
  if (!layers) throw new ShareError("Summary versi ini belum tersedia.", 409);

  const extractions = await listExtractions(db, userId, input.recordingId);
  const snapshotInput = {
    title: recording.title,
    sessionType: recording.sessionType,
    recordedAt: recording.recordedAt,
    durationMs: recording.durationMs,
    brainName,
    layers,
    segments: detail.segments,
    speakers: detail.speakers,
    anonymize: input.anonymize,
  };
  // Peta berawan ikut bila muat; bila salinan terlalu besar, peta ringkas di summary yang dipakai.
  let snapshot = buildShareSnapshot({ ...snapshotInput, map: recordingMapFor({ extractions, layers, segments: detail.segments, otherTitle: "Lain-lain" }) });
  if (JSON.stringify(snapshot).length > MAX_SNAPSHOT_CHARS) snapshot = buildShareSnapshot(snapshotInput);
  if (JSON.stringify(snapshot).length > MAX_SNAPSHOT_CHARS) throw new ShareError("Summary ini terlalu besar untuk dibagikan.", 413);

  const active = await readAsUser(
    db,
    userId,
    (sql) => sql`select count(*)::int as n from share_links
                 where recording_id = ${input.recordingId} and revoked_at is null and expires_at > now()`,
  );
  if (z.object({ n: z.number() }).parse(active[0]).n >= MAX_ACTIVE_LINKS) {
    throw new ShareError("Rekaman ini sudah mencapai batas link aktif. Cabut salah satunya dulu.", 409);
  }

  // Id dibuat di sini karena menjadi data tambahan enkripsi token.
  const id = crypto.randomUUID();
  const token = newInviteToken();
  const tokenHash = await hashInviteToken(token);
  const tokenCiphertext = await encryptShareToken(tokenKey, id, token);
  const expiresAt = new Date(Date.now() + SHARE_DURATIONS[input.duration].ms);
  try {
    const [row] = await withUser(db, userId, (tx) =>
      tx
        .insert(shareLinks)
        .values({
          id,
          tokenCiphertext,
          recordingId: input.recordingId,
          brainId: input.brainId,
          createdBy: userId,
          tokenHash,
          snapshot,
          anonymized: input.anonymize,
          expiresAt,
        })
        .returning({ id: shareLinks.id }),
    );
    return { id: row.id, token, expiresAt: expiresAt.toISOString() };
  } catch {
    // Row Level Security menolak: bukan pemilik rekaman, atau bukan editor/pemilik brain yang memuatnya.
    throw new ShareError("Kamu tidak boleh membagikan versi ini.", 403);
  }
}

const itemRow = z.object({
  id: z.string(),
  brain_id: z.string().nullable(),
  brain_name: z.string().nullable(),
  anonymized: z.boolean(),
  expires_at: z.coerce.date(),
  created_at: z.coerce.date(),
  view_count: z.number(),
  mine: z.boolean(),
  creator_name: z.string().nullable(),
  copyable: z.boolean(),
});

/** Link aktif sebuah rekaman yang boleh dikelola pengguna (pembuat, pemilik rekaman, pemilik brain). */
export async function listShareLinks(db: string, userId: string, recordingId: string): Promise<ShareLinkItem[]> {
  const rows = await readAsUser(
    db,
    userId,
    (sql) => sql`select l.id, l.brain_id, b.name as brain_name, l.anonymized, l.expires_at, l.created_at, l.view_count,
                        l.created_by = current_setting('app.user_id', true) as mine,
                        p.name as creator_name, l.token_ciphertext is not null as copyable
                 from share_links l
                 left join brains b on b.id = l.brain_id
                 left join profiles p on p.id = l.created_by
                 where l.recording_id = ${recordingId} and l.revoked_at is null and l.expires_at > now()
                 order by l.created_at desc`,
  );
  return z
    .array(itemRow)
    .parse(rows)
    .map((r) => ({
      id: r.id,
      brainId: r.brain_id,
      brainName: r.brain_name,
      anonymized: r.anonymized,
      expiresAt: r.expires_at.toISOString(),
      createdAt: r.created_at.toISOString(),
      viewCount: r.view_count,
      mine: r.mine,
      creatorName: r.mine ? null : r.creator_name,
      copyable: r.copyable,
    }));
}

const contextRow = z.object({ title: z.string(), status: z.string(), mine: z.boolean(), has_summary: z.boolean() });

/**
 * Data ringan untuk halaman Kelola Link (bagian 31): judul, status, kepemilikan, dan ada-tidaknya summary dasar, tanpa
 * memuat transkrip. `null` bila rekaman tidak terlihat oleh pengguna.
 */
export async function getShareContext(
  db: string,
  userId: string,
  recordingId: string,
): Promise<{ title: string; done: boolean; mine: boolean; hasSummary: boolean } | null> {
  const rows = await readAsUser(
    db,
    userId,
    (sql) => sql`select r.title, r.status::text as status, r.owner_id = current_setting('app.user_id', true) as mine,
                        exists (select 1 from summaries s join brains b on b.id = s.brain_id and b.type = 'main'
                                where s.recording_id = r.id) as has_summary
                 from recordings r where r.id = ${recordingId}`,
  );
  const row = contextRow.safeParse(rows[0]);
  if (!row.success) return null;
  return { title: row.data.title, done: row.data.status === "done", mine: row.data.mine, hasSummary: row.data.has_summary };
}

/** Jumlah link aktif rekaman ini yang terlihat oleh pengguna, untuk tombol Kelola Link. */
export async function countShareLinks(db: string, userId: string, recordingId: string): Promise<number> {
  const rows = await readAsUser(
    db,
    userId,
    (sql) => sql`select count(*)::int as n from share_links
                 where recording_id = ${recordingId} and revoked_at is null and expires_at > now()`,
  );
  return z.object({ n: z.number() }).parse(rows[0]).n;
}

const tokenRow = z.object({ id: z.string(), recording_id: z.string(), token_ciphertext: z.string().nullable() });

/**
 * Token link aktif untuk disalin lagi (bagian 31), hanya bagi yang boleh melihat link itu (Row Level Security baca).
 * `null` bila link tidak ada, tidak terlihat, sudah tidak berlaku, buatan kode lama, atau kuncinya berbeda.
 */
export async function getShareLinkToken(
  db: string,
  userId: string,
  linkId: string,
  tokenKey: CryptoKey | null,
): Promise<{ recordingId: string; token: string } | null> {
  if (!tokenKey) return null;
  const rows = await readAsUser(
    db,
    userId,
    (sql) => sql`select id, recording_id, token_ciphertext from share_links
                 where id = ${linkId} and revoked_at is null and expires_at > now()`,
  );
  const row = tokenRow.safeParse(rows[0]);
  if (!row.success || !row.data.token_ciphertext) return null;
  const token = await decryptShareToken(tokenKey, row.data.id, row.data.token_ciphertext);
  return token ? { recordingId: row.data.recording_id, token } : null;
}

/** Mencabut link; `false` bila tidak ada, sudah dicabut, atau pengguna tidak boleh mengelolanya. */
export async function revokeShareLink(db: string, userId: string, linkId: string): Promise<boolean> {
  const rows = await withUser(db, userId, (tx) =>
    tx
      .update(shareLinks)
      .set({ revokedAt: new Date() })
      .where(and(eq(shareLinks.id, linkId), isNull(shareLinks.revokedAt)))
      .returning({ id: shareLinks.id }),
  );
  return rows.length > 0;
}

const openedRow = z.object({
  opened: z
    .object({
      snapshot: z.unknown(),
      expiresAt: z.coerce.date(),
      // Suntingan peta terbaru dan, untuk link yang menyamarkan nama, nama pembicara saat ini (bagian 35).
      edits: z.array(z.object({ kind: z.enum(MAP_KINDS), doc: z.unknown(), editedAt: z.coerce.date() })).default([]),
      speakers: z.array(z.object({ speaker: z.number().int(), name: z.string() })).default([]),
    })
    .nullable(),
});

export interface SharedMapEdits {
  mindMap: { doc: MindMapDoc; at: string } | null;
  concept: { doc: ConceptDoc; at: string } | null;
}

/**
 * Membuka link untuk penerima tanpa login. `null` bila token salah bentuk, tidak ada, kedaluwarsa, atau dicabut:
 * semuanya tampil sama supaya link yang pernah ada tidak bisa ditebak.
 */
export async function openShareLink(
  db: string,
  token: string,
): Promise<{ snapshot: ShareSnapshot; expiresAt: string; edits: SharedMapEdits } | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const hash = await hashInviteToken(token);
  const rows = await callAsAnonymous(db, (sql) => sql`select open_share_link(${hash}) as opened`);
  const opened = openedRow.parse(rows[0]).opened;
  if (!opened) return null;
  const snapshot = shareSnapshotSchema.safeParse(opened.snapshot);
  if (!snapshot.success) return null;
  // Penerima selalu melihat suntingan terbaru (bagian 35). Nama pembicara disamarkan dengan aturan yang sama seperti
  // salinan summary; nama yang diketik sendiri dan bukan nama pembicara tidak dikenali.
  const hide = snapshot.data.anonymized ? anonymizer(opened.speakers) : (text: string) => text;
  const edits: SharedMapEdits = { mindMap: null, concept: null };
  for (const edit of opened.edits) {
    const parsed = parseMapDoc(edit.kind, edit.doc);
    if (!parsed.ok) continue;
    const at = edit.editedAt.toISOString();
    if (parsed.kind === "mindmap") edits.mindMap = { doc: mapMindMapDocText(parsed.doc, hide), at };
    else edits.concept = { doc: mapConceptDocText(parsed.doc, hide), at };
  }
  return { snapshot: snapshot.data, expiresAt: opened.expiresAt.toISOString(), edits };
}

/** Pembersihan harian: menghapus link yang kedaluwarsa atau dicabut lebih dari sehari lalu. */
export async function purgeShareLinks(db: string): Promise<number> {
  const rows = await callAsAnonymous(db, (sql) => sql`select purge_share_links() as n`);
  return z.object({ n: z.number() }).parse(rows[0]).n;
}
