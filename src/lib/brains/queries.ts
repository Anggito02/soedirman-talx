import { z } from "zod";
import { readAsUser } from "@/lib/db/client";
import { RECORDING_STATUSES } from "@/lib/recordings/status";
import { BRAINS_PER_PAGE, likePattern, offsetOf, pageCount, RECORDINGS_PER_PAGE, type Page } from "@/lib/paging";
import { loadBrainMembership } from "@/lib/pipeline/brain-store";
import { readPrefs, type SummaryPrefs } from "@/lib/prefs/schemas";
import { brainSummarySchema, type BrainSummary } from "@/lib/pipeline/schemas";

/** Pembacaan brain untuk halaman (docs/PLAN.md bagian 5 dan 14, Fase 2). Tunduk pada Row Level Security. */

const typeSchema = z.enum(["main", "private", "collective"]);
export type BrainType = z.infer<typeof typeSchema>;

const roleSchema = z.enum(["owner", "editor", "viewer"]);
export type BrainRole = z.infer<typeof roleSchema>;

const brainRow = z.object({
  id: z.string(),
  type: typeSchema,
  name: z.string(),
  topic: z.string().nullable(),
  description: z.string().nullable(),
  recording_count: z.coerce.number(),
  role: roleSchema,
  creator: z.boolean(),
  member_count: z.coerce.number(),
});

export interface BrainItem {
  id: string;
  type: BrainType;
  name: string;
  topic: string | null;
  description: string | null;
  recordingCount: number;
  /** Peran pengguna di brain ini; selalu `owner` untuk Main dan Private Brain. */
  role: BrainRole;
  /** Pengguna adalah pembuat brain (pemilik tetap). */
  creator: boolean;
  /** Jumlah orang di brain ini, termasuk pembuatnya. */
  memberCount: number;
}

const toItem = (r: z.infer<typeof brainRow>): BrainItem => ({
  id: r.id,
  type: r.type,
  name: r.name,
  topic: r.topic,
  description: r.description,
  recordingCount: r.recording_count,
  role: r.role,
  creator: r.creator,
  memberCount: r.member_count,
});

const BRAIN_COLUMNS = `b.id, b.type, b.name, b.topic, b.description,
  (select count(*) from brain_recordings br where br.brain_id = b.id) as recording_count,
  brain_role(b.id) as role,
  b.owner_id = current_setting('app.user_id', true) as creator,
  1 + (select count(*) from brain_members m where m.brain_id = b.id) as member_count`;

/**
 * Batas brain di pilihan brain (halaman rekaman, Kelola Link, rekam, unggah). Daftar lengkap ada di Beranda yang
 * berhalaman; batas ini menjaga kueri dan halaman tetap ringan bila satu pengguna punya sangat banyak brain.
 */
export const MAX_BRAINS_LISTED = 300;

export interface BrainList {
  items: BrainItem[];
  /** Ada brain lain di luar batas `MAX_BRAINS_LISTED`; halaman menampilkan catatannya (temuan LOW bagian 38). */
  truncated: boolean;
}

/**
 * Brain yang bisa dibaca pengguna: Main Brain dulu, lalu (bila `recordingId` diisi) brain yang memuat rekaman itu,
 * supaya versi summary per brain tidak hilang karena batas, lalu yang terbaru.
 */
export async function listBrains(databaseUrl: string, userId: string, options: { recordingId?: string } = {}): Promise<BrainList> {
  const recordingId = options.recordingId ?? null;
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select ${sql.unsafe(BRAIN_COLUMNS)}
                 from brains b
                 order by (b.type = 'main') desc,
                          exists (select 1 from brain_recordings br where br.brain_id = b.id and br.recording_id = ${recordingId}) desc,
                          b.created_at desc, b.id desc
                 limit ${MAX_BRAINS_LISTED + 1}`,
  );
  const items = z.array(brainRow).parse(rows).map(toItem);
  return { items: items.slice(0, MAX_BRAINS_LISTED), truncated: items.length > MAX_BRAINS_LISTED };
}

const countRow = z.object({ n: z.coerce.number() });

/** Satu halaman brain pengguna untuk Beranda (docs/PLAN.md bagian 32), urutannya sama dengan `listBrains`. */
export async function listBrainsPage(databaseUrl: string, userId: string, page: number): Promise<Page<BrainItem>> {
  const [countRows, rows] = await Promise.all([
    readAsUser(databaseUrl, userId, (sql) => sql`select count(*) as n from brains`),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select ${sql.unsafe(BRAIN_COLUMNS)}
                   from brains b
                   order by (b.type = 'main') desc, b.created_at desc, b.id desc
                   limit ${BRAINS_PER_PAGE} offset ${offsetOf(page, BRAINS_PER_PAGE)}`,
    ),
  ]);
  const total = countRow.parse(countRows[0]).n;
  return { total, page, pageCount: pageCount(total, BRAINS_PER_PAGE), items: z.array(brainRow).parse(rows).map(toItem) };
}

const memberRow = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(RECORDING_STATUSES),
  session_type: z.enum(["learning", "interview", "meeting", "other"]),
  duration_ms: z.number().nullable(),
  recorded_at: z.coerce.date(),
  mine: z.boolean(),
  added_by: z.string().nullable(),
});

export interface BrainRecording {
  id: string;
  title: string;
  status: z.infer<typeof memberRow>["status"];
  sessionType: z.infer<typeof memberRow>["session_type"];
  durationMs: number | null;
  recordedAt: string;
  /** Rekaman milik pengguna sendiri. */
  mine: boolean;
  /** Nama yang memasukkan rekaman, bila terlihat (sesama anggota). */
  addedBy: string | null;
}

export interface BrainPerson {
  userId: string;
  name: string;
  role: BrainRole;
  /** Pembuat brain: pemilik tetap yang tidak bisa dikeluarkan. */
  creator: boolean;
}

export interface BrainInvite {
  id: string;
  role: "editor" | "viewer";
  expiresAt: string;
  createdAt: string;
}

/** Rekaman brain dimuat per halaman lewat `listBrainRecordings`, bukan di sini (docs/PLAN.md bagian 32). */
export interface BrainDetail extends BrainItem {
  /** Orang di Collective Brain (kosong untuk brain lain). */
  people: BrainPerson[];
  /** Undangan yang masih berlaku; hanya terbaca pemilik brain. */
  invites: BrainInvite[];
}

const personRow = z.object({ user_id: z.string(), name: z.string(), role: roleSchema, creator: z.boolean() });
const inviteRow = z.object({ id: z.string(), role: z.enum(["editor", "viewer"]), expires_at: z.coerce.date(), created_at: z.coerce.date() });

/** Satu brain beserta anggotanya, atau `null` bila tidak ada atau tidak boleh dilihat pengguna. */
export async function getBrain(databaseUrl: string, userId: string, brainId: string): Promise<BrainDetail | null> {
  const [brainRows, peopleRows, inviteRows] = await Promise.all([
    readAsUser(databaseUrl, userId, (sql) => sql`select ${sql.unsafe(BRAIN_COLUMNS)} from brains b where b.id = ${brainId}`),
    // Pembuat lebih dulu, lalu anggota lain menurut waktu bergabung. Nama terlihat sesama anggota.
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select p.id as user_id, p.name, 'owner' as role, true as creator, b.created_at as joined
                   from brains b join profiles p on p.id = b.owner_id
                   where b.id = ${brainId} and b.type = 'collective'
                   union all
                   select m.user_id, coalesce(p.name, 'Anggota'), m.role::text, false, m.created_at
                   from brain_members m left join profiles p on p.id = m.user_id
                   where m.brain_id = ${brainId}
                   order by creator desc, joined`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select id, role, expires_at, created_at from brain_invites
                   where brain_id = ${brainId} and revoked_at is null and expires_at > now()
                   order by created_at desc`,
    ),
  ]);
  const row = brainRow.safeParse(brainRows[0]);
  if (!row.success) return null;
  return {
    ...toItem(row.data),
    people: z
      .array(personRow)
      .parse(peopleRows)
      .map((p) => ({ userId: p.user_id, name: p.name, role: p.role, creator: p.creator })),
    invites: z
      .array(inviteRow)
      .parse(inviteRows)
      .map((i) => ({ id: i.id, role: i.role, expiresAt: i.expires_at.toISOString(), createdAt: i.created_at.toISOString() })),
  };
}

const sourcesRow = z.object({
  ready: z.coerce.number(),
  sources: z.array(z.object({ id: z.string(), title: z.string() })),
});

/**
 * Bahan bagian summary brain tanpa memuat semua rekamannya: jumlah rekaman yang sudah selesai, dan judul rekaman yang
 * dirujuk summary brain (yang masih ada di brain dan boleh dilihat pengguna).
 */
export async function getBrainSummarySources(
  databaseUrl: string,
  userId: string,
  brainId: string,
): Promise<{ readyCount: number; titles: Map<string, string> }> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select
                   (select count(*) from brain_recordings br join recordings r on r.id = br.recording_id
                    where br.brain_id = ${brainId} and r.status = 'done') as ready,
                   coalesce((select json_agg(json_build_object('id', r.id, 'title', r.title))
                             from brain_summaries s
                             cross join lateral jsonb_array_elements_text(s.recording_ids) as ref(id)
                             join brain_recordings br on br.brain_id = s.brain_id and br.recording_id::text = ref.id
                             join recordings r on r.id = br.recording_id
                             where s.brain_id = ${brainId}), '[]'::json) as sources`,
  );
  const row = sourcesRow.parse(rows[0]);
  return { readyCount: row.ready, titles: new Map(row.sources.map((s) => [s.id, s.title])) };
}

const toRecording = (r: z.infer<typeof memberRow>): BrainRecording => ({
  id: r.id,
  title: r.title,
  status: r.status,
  sessionType: r.session_type,
  durationMs: r.duration_ms,
  recordedAt: r.recorded_at.toISOString(),
  mine: r.mine,
  addedBy: r.added_by,
});

/** Satu halaman rekaman di brain ini, dengan cari judul (docs/PLAN.md bagian 32). */
export async function listBrainRecordings(
  databaseUrl: string,
  userId: string,
  brainId: string,
  { query, page }: { query: string | null; page: number },
): Promise<Page<BrainRecording>> {
  const pattern = query ? likePattern(query) : null;
  const [countRows, rows] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select count(*) as n from brain_recordings br join recordings r on r.id = br.recording_id
                   where br.brain_id = ${brainId} and (${pattern}::text is null or r.title ilike ${pattern})`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select r.id, r.title, r.status, r.session_type, r.duration_ms, r.recorded_at,
                          r.owner_id = current_setting('app.user_id', true) as mine, p.name as added_by
                   from brain_recordings br
                   join recordings r on r.id = br.recording_id
                   left join profiles p on p.id = br.added_by
                   where br.brain_id = ${brainId} and (${pattern}::text is null or r.title ilike ${pattern})
                   order by r.recorded_at desc, r.id desc
                   limit ${RECORDINGS_PER_PAGE} offset ${offsetOf(page, RECORDINGS_PER_PAGE)}`,
    ),
  ]);
  const total = countRow.parse(countRows[0]).n;
  return {
    total,
    page,
    pageCount: pageCount(total, RECORDINGS_PER_PAGE),
    items: z.array(memberRow).parse(rows).map(toRecording),
  };
}

/** Brain mana saja yang memuat rekaman ini. */
export async function brainIdsOfRecording(databaseUrl: string, userId: string, recordingId: string): Promise<string[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select brain_id from brain_recordings where recording_id = ${recordingId}`,
  );
  return z
    .array(z.object({ brain_id: z.string() }))
    .parse(rows)
    .map((r) => r.brain_id);
}

const summaryRow = z.object({
  status: z.enum(["processing", "done", "failed"]),
  error: z.string().nullable(),
  layers: z.unknown(),
  recording_ids: z.array(z.string()),
  source_at: z.coerce.date().nullable(),
  updated_at: z.coerce.date(),
});

export interface BrainSummaryInfo {
  status: "processing" | "done" | "failed";
  error: string | null;
  layers: BrainSummary | null;
  /** Rekaman yang ikut disusun; nomor rujukan di `layers` (mulai 1) mengikuti urutan ini. */
  recordingIds: string[];
  /** Anggota brain atau summary rekaman sudah berubah sejak ringkasan ini disusun. */
  outdated: boolean;
  updatedAt: string;
}

/** Summary gabungan sebuah brain, atau `null` bila belum pernah dibuat. */
export async function getBrainSummary(databaseUrl: string, userId: string, brainId: string): Promise<BrainSummaryInfo | null> {
  const [rows, source] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select status, error, layers, recording_ids, source_at, updated_at
                   from brain_summaries where brain_id = ${brainId}`,
    ),
    loadBrainMembership(databaseUrl, userId, brainId),
  ]);
  const row = summaryRow.safeParse(rows[0]);
  if (!row.success) return null;
  const layers = brainSummarySchema.safeParse(row.data.layers);
  const current = source?.recordingIds ?? [];
  const stored = row.data.recording_ids;
  const sameMembers = current.length === stored.length && current.every((id) => stored.includes(id));
  const newer = Boolean(source?.sourceAt && row.data.source_at && source.sourceAt > row.data.source_at);
  return {
    status: row.data.status,
    error: row.data.error,
    layers: layers.success ? layers.data : null,
    recordingIds: stored,
    outdated: row.data.status === "done" && (!sameMembers || newer),
    updatedAt: row.data.updated_at.toISOString(),
  };
}

/** Preferensi summary milik Main Brain; `null` untuk brain lain, yang tidak menyimpannya. */
export async function getSummaryPrefs(databaseUrl: string, userId: string, brainId: string): Promise<SummaryPrefs | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select summary_prefs from brains where id = ${brainId} and type = 'main'`,
  );
  if (rows.length === 0) return null;
  return readPrefs(z.object({ summary_prefs: z.unknown() }).safeParse(rows[0]).data?.summary_prefs);
}

const invitePreviewRow = z.object({
  brain_id: z.string(),
  brain_name: z.string(),
  role: z.enum(["owner", "editor", "viewer"]),
  inviter: z.string(),
  valid: z.boolean(),
  member: z.boolean(),
});

export type InvitePreview = z.infer<typeof invitePreviewRow>;

/** Brain dan peran yang ditawarkan sebuah tautan undangan; `null` bila tautannya tidak dikenal. */
export async function peekInvite(databaseUrl: string, userId: string, token: string): Promise<InvitePreview | null> {
  const rows = await readAsUser(databaseUrl, userId, (sql) => sql`select * from peek_brain_invite(${token})`);
  return invitePreviewRow.safeParse(rows[0]).data ?? null;
}
