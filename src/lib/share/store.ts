import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { hashInviteToken, newInviteToken } from "@/lib/brains/invites";
import { callAsAnonymous, readAsUser, withUser } from "@/lib/db/client";
import { shareLinks } from "@/lib/db/schema";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { getBrainVersion, getRecordingDetail } from "@/lib/recordings/queries";
import { MAX_ACTIVE_LINKS, SHARE_DURATIONS, SHARE_TOKEN_PATTERN, type ShareDuration } from "./durations";
import { buildShareSnapshot, MAX_SNAPSHOT_CHARS, shareSnapshotSchema, type ShareSnapshot } from "./snapshot";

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

export interface ShareLinkItem {
  id: string;
  brainId: string | null;
  brainName: string | null;
  anonymized: boolean;
  expiresAt: string;
  createdAt: string;
  viewCount: number;
  /** Dibuat pengguna yang sedang melihat. */
  mine: boolean;
}

const brainRow = z.object({ name: z.string(), type: z.enum(["main", "private", "collective"]) });

export async function createShareLink(
  db: string,
  userId: string,
  input: { recordingId: string; brainId: string | null; duration: ShareDuration; anonymize: boolean },
): Promise<{ id: string; token: string; expiresAt: string }> {
  const detail = await getRecordingDetail(db, userId, input.recordingId);
  if (!detail) throw new ShareError("Rekaman tidak ditemukan.", 404);
  if (detail.recording.status !== "done") throw new ShareError("Rekaman ini belum selesai diproses.", 409);

  let layers: SummaryLayers | null;
  let brainName: string | null = null;
  if (input.brainId === null) {
    // Summary dasar hanya oleh pemilik rekaman (aturan 9); anggota Collective Brain tidak punya versi ini.
    if (!detail.recording.mine) throw new ShareError("Hanya pemilik rekaman yang bisa membagikan summary dasarnya.", 403);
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

  const snapshot = buildShareSnapshot({
    title: detail.recording.title,
    sessionType: detail.recording.sessionType,
    recordedAt: detail.recording.recordedAt,
    durationMs: detail.recording.durationMs,
    brainName,
    layers,
    segments: detail.segments,
    speakers: detail.speakers,
    anonymize: input.anonymize,
  });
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

  const token = newInviteToken();
  const tokenHash = await hashInviteToken(token);
  const expiresAt = new Date(Date.now() + SHARE_DURATIONS[input.duration].ms);
  try {
    const [row] = await withUser(db, userId, (tx) =>
      tx
        .insert(shareLinks)
        .values({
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
});

/** Link aktif sebuah rekaman yang boleh dikelola pengguna (pembuat, pemilik rekaman, pemilik brain). */
export async function listShareLinks(db: string, userId: string, recordingId: string): Promise<ShareLinkItem[]> {
  const rows = await readAsUser(
    db,
    userId,
    (sql) => sql`select l.id, l.brain_id, b.name as brain_name, l.anonymized, l.expires_at, l.created_at, l.view_count,
                        l.created_by = current_setting('app.user_id', true) as mine
                 from share_links l left join brains b on b.id = l.brain_id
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
    }));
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
  opened: z.object({ snapshot: z.unknown(), expiresAt: z.coerce.date() }).nullable(),
});

/**
 * Membuka link untuk penerima tanpa login. `null` bila token salah bentuk, tidak ada, kedaluwarsa, atau dicabut:
 * semuanya tampil sama supaya link yang pernah ada tidak bisa ditebak.
 */
export async function openShareLink(db: string, token: string): Promise<{ snapshot: ShareSnapshot; expiresAt: string } | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const hash = await hashInviteToken(token);
  const rows = await callAsAnonymous(db, (sql) => sql`select open_share_link(${hash}) as opened`);
  const opened = openedRow.parse(rows[0]).opened;
  if (!opened) return null;
  const snapshot = shareSnapshotSchema.safeParse(opened.snapshot);
  return snapshot.success ? { snapshot: snapshot.data, expiresAt: opened.expiresAt.toISOString() } : null;
}

/** Pembersihan harian: menghapus link yang kedaluwarsa atau dicabut lebih dari sehari lalu. */
export async function purgeShareLinks(db: string): Promise<number> {
  const rows = await callAsAnonymous(db, (sql) => sql`select purge_share_links() as n`);
  return z.object({ n: z.number() }).parse(rows[0]).n;
}
