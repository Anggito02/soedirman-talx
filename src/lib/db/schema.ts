import { sql } from "drizzle-orm";
import { RECORDING_STATUSES } from "@/lib/recordings/status";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

/**
 * Skema akun, workspace, brain (Fase 0), serta rekaman dan hasil pemrosesannya (Fase 1).
 * Lihat docs/PLAN.md bagian 5.
 *
 * Hak akses dijaga Row Level Security. Identitas pengguna dibaca dari
 * `app.user_id`, yang disetel per transaksi oleh `withUser` di ./client.ts.
 *
 * Tabel baru TIDAK otomatis bisa diakses aplikasi: migrasinya harus memberi
 * GRANT ke `app_user` dan mengaktifkan RLS (dijaga tes di tests/db/rls.test.ts).
 *
 * `is_workspace_member`, `is_workspace_admin`, dan `workspace_has_members` adalah fungsi SECURITY
 * DEFINER (migrasi 0002 dan 0004). Migrasi 0004 juga memasang pemicu yang menolak keluarnya admin
 * terakhir sebuah workspace. Kebijakan memakainya, bukan subquery langsung ke workspace_members,
 * supaya kebijakan antar-tabel tidak saling memanggil tanpa henti.
 */

const currentUser = sql`current_setting('app.user_id', true)`;

/**
 * Pemeriksa hak akses berbasis brain dan rekaman (Fase 3, docs/PLAN.md bagian 14 potongan pertama). Semuanya fungsi
 * SECURITY DEFINER di migrasi 0018, supaya kebijakan antartabel tidak saling memanggil tanpa henti.
 * Main dan Private Brain hanya punya pemilik; anggota lain hanya ada di Collective Brain.
 */
const canReadBrain = (brainId: unknown) => sql`can_read_brain(${brainId})`;
const canEditBrain = (brainId: unknown) => sql`can_edit_brain(${brainId})`;
const isBrainOwner = (brainId: unknown) => sql`is_brain_owner(${brainId})`;
const sharedWithMe = (recordingId: unknown) => sql`recording_shared_with_me(${recordingId})`;
const recordingInBrain = (recordingId: unknown, brainId: unknown) => sql`recording_in_brain(${recordingId}, ${brainId})`;

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** `id` berupa teks karena mengikuti id pengguna dari pustaka login. */
export const profiles = pgTable(
  "profiles",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** Bahasa antarmuka pilihan pengguna (docs/PLAN.md bagian 22); kosong berarti belum memilih. */
    locale: text("locale"),
    /** Summary rekaman baru langsung disusun tanpa menunggu tombol (docs/PLAN.md bagian 29). */
    autoSummary: boolean("auto_summary").notNull().default(false),
    /** Tab halaman rekaman yang dinyalakan atau dimatikan (docs/PLAN.md bagian 40); kosong berarti bawaan. */
    recordingTabs: jsonb("recording_tabs").notNull().default({}),
    /** Diisi admin untuk menonaktifkan akun (docs/PLAN.md bagian 41); ditegakkan oleh `set_app_user`. */
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    ...timestamps,
  },
  () => [
    check("profiles_locale_valid", sql`locale is null or locale in ('id', 'en')`),
    // Pengguna membaca, membuat, dan mengubah profilnya sendiri, tetapi tidak menghapusnya:
    // penghapusan akun berantai ke workspace, jadi kelak dilakukan lewat prosedur khusus.
    pgPolicy("profiles_self", { for: "select", using: sql`id = ${currentUser}` }),
    // Nama sesama anggota Collective Brain terlihat (keputusan 6 potongan pertama Fase 3).
    pgPolicy("profiles_brain_peers", { for: "select", using: sql`shares_brain_with(id)` }),
    pgPolicy("profiles_self_insert", { for: "insert", withCheck: sql`id = ${currentUser}` }),
    pgPolicy("profiles_self_update", {
      for: "update",
      using: sql`id = ${currentUser}`,
      withCheck: sql`id = ${currentUser}`,
    }),
  ],
).enableRLS();

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** Pembuat boleh melihat workspace sebelum dirinya tercatat sebagai anggota. */
    createdBy: text("created_by").notNull().references(() => profiles.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [
    index("workspaces_created_by_idx").on(t.createdBy),
    pgPolicy("workspaces_member_read", {
      for: "select",
      using: sql`created_by = ${currentUser} or is_workspace_member(id)`,
    }),
    pgPolicy("workspaces_create", { for: "insert", withCheck: sql`created_by = ${currentUser}` }),
    pgPolicy("workspaces_admin_update", {
      for: "update",
      using: sql`is_workspace_admin(id)`,
      withCheck: sql`is_workspace_admin(id)`,
    }),
    pgPolicy("workspaces_admin_delete", { for: "delete", using: sql`is_workspace_admin(id)` }),
  ],
).enableRLS();

export const workspaceRole = pgEnum("workspace_role", ["admin", "member"]);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
    role: workspaceRole("role").notNull().default("member"),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index("workspace_members_user_id_idx").on(t.userId),
    // Anggota melihat rekan satu workspace.
    pgPolicy("workspace_members_self_read", { for: "select", using: sql`is_workspace_member(workspace_id)` }),
    // Pembuat workspace mendaftarkan dirinya sebagai admin pertama selagi workspace masih kosong;
    // setelah itu hanya admin yang menambah anggota.
    pgPolicy("workspace_members_add", {
      for: "insert",
      withCheck: sql`is_workspace_admin(workspace_id) or (user_id = ${currentUser} and role = 'admin' and not workspace_has_members(workspace_id) and exists (select 1 from workspaces w where w.id = workspace_members.workspace_id and w.created_by = ${currentUser}))`,
    }),
    pgPolicy("workspace_members_admin_update", {
      for: "update",
      using: sql`is_workspace_admin(workspace_id)`,
      withCheck: sql`is_workspace_admin(workspace_id)`,
    }),
    // Admin mengeluarkan anggota; anggota boleh keluar sendiri.
    pgPolicy("workspace_members_remove", {
      for: "delete",
      using: sql`is_workspace_admin(workspace_id) or user_id = ${currentUser}`,
    }),
  ],
).enableRLS();

export const brainType = pgEnum("brain_type", ["main", "private", "collective"]);

export const brains = pgTable(
  "brains",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: brainType("type").notNull(),
    ownerId: text("owner_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    topic: text("topic"),
    description: text("description"),
    /** Ringkasan isi brain yang dipakai sebagai konteks AI. */
    contextSummary: text("context_summary"),
    /** Preferensi summary (detail dan fokus), dipakai pada Main Brain; bentuknya dijaga `summaryPrefsSchema`. */
    summaryPrefs: jsonb("summary_prefs"),
    ...timestamps,
  },
  (t) => [
    // Tepat satu Main Brain per pengguna.
    uniqueIndex("brains_one_main_per_owner").on(t.ownerId).where(sql`type = 'main'`),
    index("brains_owner_id_idx").on(t.ownerId),
    index("brains_workspace_id_idx").on(t.workspaceId),
    // Hanya collective brain yang terikat workspace; Main dan Private Brain tidak.
    check("brains_collective_has_workspace", sql`(type = 'collective') = (workspace_id is not null)`),
    // Aturan 2 di docs/PLAN.md bagian 6: Main dan Private Brain hanya untuk pemiliknya.
    // Brain hanya boleh ditempelkan ke workspace yang pemiliknya ikuti.
    pgPolicy("brains_owner", {
      for: "all",
      using: sql`owner_id = ${currentUser}`,
      withCheck: sql`owner_id = ${currentUser} and (workspace_id is null or is_workspace_member(workspace_id))`,
    }),
    // Main Brain tidak bisa dihapus lewat aplikasi; ia hanya hilang bersama akunnya (cascade).
    pgPolicy("brains_main_not_deletable", { as: "restrictive", for: "delete", using: sql`type <> 'main'` }),
    // Aturan 3: anggota Collective Brain membaca; pemilik tambahan (peran owner) mengubah dan menghapus.
    pgPolicy("brains_member_read", { for: "select", using: sql`type = 'collective' and ${canReadBrain(t.id)}` }),
    pgPolicy("brains_coowner_update", {
      for: "update",
      using: sql`type = 'collective' and ${isBrainOwner(t.id)}`,
      withCheck: sql`type = 'collective' and ${isBrainOwner(t.id)}`,
    }),
    pgPolicy("brains_coowner_delete", { for: "delete", using: sql`type = 'collective' and ${isBrainOwner(t.id)}` }),
  ],
).enableRLS();

export const brainRole = pgEnum("brain_role", ["owner", "editor", "viewer"]);

/**
 * Anggota Collective Brain selain pembuatnya (pembuat adalah `brains.owner_id`, selalu pemilik). Ditambahkan hanya
 * lewat fungsi `accept_brain_invite`, jadi tidak ada kebijakan INSERT.
 */
export const brainMembers = pgTable(
  "brain_members",
  {
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    role: brainRole("role").notNull().default("viewer"),
    /** Undangan yang dipakai untuk bergabung, bila ada. */
    inviteId: uuid("invite_id"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.brainId, t.userId] }),
    index("brain_members_user_idx").on(t.userId),
    pgPolicy("brain_members_read", { for: "select", using: canReadBrain(t.brainId) }),
    pgPolicy("brain_members_owner_update", {
      for: "update",
      using: isBrainOwner(t.brainId),
      withCheck: isBrainOwner(t.brainId),
    }),
    // Pemilik mengeluarkan anggota; anggota boleh keluar sendiri.
    pgPolicy("brain_members_remove", { for: "delete", using: sql`${isBrainOwner(t.brainId)} or user_id = ${currentUser}` }),
  ],
).enableRLS();

/** Tautan undangan ke Collective Brain. Token hanya disimpan sebagai hash SHA-256. */
export const brainInvites = pgTable(
  "brain_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    role: brainRole("role").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("brain_invites_token_idx").on(t.tokenHash),
    index("brain_invites_brain_idx").on(t.brainId),
    check("brain_invites_role_not_owner", sql`role <> 'owner'`),
    pgPolicy("brain_invites_owner", {
      for: "all",
      using: isBrainOwner(t.brainId),
      withCheck: sql`${isBrainOwner(t.brainId)} and created_by = ${currentUser}
        and exists (select 1 from brains b where b.id = brain_id and b.type = 'collective')`,
    }),
  ],
).enableRLS();

// ─── Fase 1: rekaman dan hasil pemrosesan ─────────────────────────────────────

export const sessionType = pgEnum("session_type", ["learning", "interview", "meeting", "other"]);
export const recordingSource = pgEnum("recording_source", ["recorded", "uploaded"]);
/**
 * "standalone": tiap potongan adalah file utuh yang tumpang-tindih 2 detik (Whisper, bahasa Jawa dan Sunda).
 * "stream": potongan adalah irisan berurutan dari satu file; digabung menjadi satu audio untuk Deepgram,
 * sehingga label pembicara konsisten di seluruh rekaman (docs/PLAN.md bagian 19).
 */
export const chunkLayout = pgEnum("chunk_layout", ["standalone", "stream"]);

export const recordingStatus = pgEnum("recording_status", RECORDING_STATUSES);

/** Pemilik rekaman adalah satu-satunya yang melihatnya di Fase 1 (aturan 1 docs/PLAN.md bagian 6). */
const ownsRecording = (recordingId: unknown) =>
  sql`exists (select 1 from recordings r where r.id = ${recordingId} and r.owner_id = ${currentUser})`;

export const recordings = pgTable(
  "recordings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    sessionType: sessionType("session_type").notNull().default("other"),
    source: recordingSource("source").notNull(),
    languageHint: text("language_hint"),
    originalFilename: text("original_filename"),
    /** Tanggal sesi sebenarnya; untuk unggahan bisa berbeda dari tanggal unggah. */
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    durationMs: integer("duration_ms"),
    status: recordingStatus("status").notNull().default("uploading"),
    layout: chunkLayout("layout").notNull().default("standalone"),
    /** Penyedia transkripsi yang dipakai pada pemrosesan terakhir. */
    transcriber: text("transcriber"),
    /** Tahap terakhir yang dikerjakan, untuk ditampilkan kepada pengguna. */
    progress: text("progress"),
    error: text("error"),
    /**
     * Kapan summary diminta (docs/PLAN.md bagian 29): saat dibuat bila "Buat summary otomatis" menyala, atau saat
     * tombol "Buat summary" diklik. Kosong berarti rantai berhenti di "Transkrip siap". Bawaan `now()` hanya untuk
     * rekaman lama dan rekaman dari kode lama; kode baru selalu mengisinya sendiri, dan bawaannya dihapus setelah deploy.
     */
    summaryRequestedAt: timestamp("summary_requested_at", { withTimezone: true }),
    /**
     * Susun ulang summary sedang menunggu (docs/PLAN.md bagian 38): diisi saat "Susun ulang summary" diklik, dikosongkan
     * setelah summary baru tersimpan. "Proses ulang" membaca penanda ini, supaya rantai yang gagal di tengah tetap
     * menyusun ulang, bukan selesai dengan summary lama.
     */
    resummaryPending: boolean("resummary_pending").notNull().default(false),
    /** Aplikasi Open API yang membuat rekaman ini (docs/PLAN.md bagian 41.3); `null` untuk rekaman dari web. */
    clientId: uuid("client_id").references((): AnyPgColumn => apiClients.id, { onDelete: "set null" }),
    /** Kunci idempoten dari header `Idempotency-Key`, unik per aplikasi. */
    clientRequestId: text("client_request_id"),
    ...timestamps,
  },
  (t) => [
    index("recordings_owner_created_idx").on(t.ownerId, t.createdAt),
    index("recordings_client_created_idx").on(t.clientId, t.createdAt).where(sql`client_id is not null`),
    // Kunci idempoten unik per aplikasi dan pemilik (temuan HIGH release-gate bagian 41; migrasi 0044).
    uniqueIndex("recordings_client_owner_request_idx").on(t.clientId, t.ownerId, t.clientRequestId).where(sql`client_request_id is not null`),
    // Cari judul dengan `ilike '%…%'` (docs/PLAN.md bagian 32); butuh ekstensi pg_trgm (migrasi 0027).
    index("recordings_title_trgm_idx").using("gin", t.title.op("gin_trgm_ops")),
    pgPolicy("recordings_owner", {
      for: "all",
      using: sql`owner_id = ${currentUser}`,
      withCheck: sql`owner_id = ${currentUser}`,
    }),
    // Aturan 1: anggota Collective Brain yang memuat rekaman ini ikut membaca.
    pgPolicy("recordings_member_read", { for: "select", using: sharedWithMe(t.id) }),
  ],
).enableRLS();

/** Potongan audio di R2. Rekaman langsung terdiri dari banyak potongan; unggahan kecil cukup satu. */
export const recordingChunks = pgTable(
  "recording_chunks",
  {
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    r2Key: text("r2_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    /** Posisi potongan pada lini waktu rekaman. Potongan rekam langsung tumpang-tindih sekitar 2 detik. */
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms"),
    transcribedAt: timestamp("transcribed_at", { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.recordingId, t.seq] }),
    pgPolicy("recording_chunks_owner", {
      for: "all",
      using: ownsRecording(t.recordingId),
      withCheck: ownsRecording(t.recordingId),
    }),
    pgPolicy("recording_chunks_member_read", { for: "select", using: sharedWithMe(t.recordingId) }),
  ],
).enableRLS();

/** Rekaman mana ada di brain mana. Satu rekaman boleh di banyak brain. */
export const brainRecordings = pgTable(
  "brain_recordings",
  {
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    addedBy: text("added_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.brainId, t.recordingId] }),
    index("brain_recordings_recording_idx").on(t.recordingId),
    pgPolicy("brain_recordings_read", { for: "select", using: sql`${ownsRecording(t.recordingId)} or ${canReadBrain(t.brainId)}` }),
    // Aturan 4: hanya pemilik rekaman yang menaruh rekamannya, ke brain yang boleh ia sunting.
    pgPolicy("brain_recordings_add", {
      for: "insert",
      withCheck: sql`added_by = ${currentUser} and ${ownsRecording(t.recordingId)} and ${canEditBrain(t.brainId)}`,
    }),
    // Pemilik rekaman mengeluarkan rekamannya; pemilik brain mengeluarkan rekaman siapa pun.
    pgPolicy("brain_recordings_remove", { for: "delete", using: sql`${ownsRecording(t.recordingId)} or ${isBrainOwner(t.brainId)}` }),
  ],
).enableRLS();

export const transcriptSegments = pgTable(
  "transcript_segments",
  {
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    /** Nomor urut di seluruh rekaman; dipakai sebagai rujukan sumber oleh ekstraksi dan summary. */
    seq: integer("seq").notNull(),
    chunkSeq: integer("chunk_seq").notNull(),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    text: text("text").notNull(),
    avgLogprob: real("avg_logprob"),
    isUncertain: boolean("is_uncertain").notNull().default(false),
    editedText: text("edited_text"),
    /** Nomor pembicara dari pemisahan pembicara (0, 1, ...); kosong bila tidak dipisahkan. */
    speaker: integer("speaker"),
  },
  (t) => [
    primaryKey({ columns: [t.recordingId, t.seq] }),
    // Pencarian di dalam brain (Fase 3 potongan ketiga); ekspresinya harus sama persis dengan kueri di src/lib/search.
    index("transcript_segments_search_idx").using("gin", sql`to_tsvector('simple', coalesce(${t.editedText}, ${t.text}))`),
    pgPolicy("transcript_segments_owner", {
      for: "all",
      using: ownsRecording(t.recordingId),
      withCheck: ownsRecording(t.recordingId),
    }),
    pgPolicy("transcript_segments_member_read", { for: "select", using: sharedWithMe(t.recordingId) }),
  ],
).enableRLS();

/** Hasil ekstraksi per bagian rekaman (tahap 3 dan 4 di docs/PLAN.md bagian 8). */
export const extractions = pgTable(
  "extractions",
  {
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    partSeq: integer("part_seq").notNull(),
    title: text("title").notNull(),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    data: jsonb("data").notNull(),
    model: text("model").notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.recordingId, t.partSeq] }),
    pgPolicy("extractions_owner", {
      for: "all",
      using: ownsRecording(t.recordingId),
      withCheck: ownsRecording(t.recordingId),
    }),
    pgPolicy("extractions_member_read", { for: "select", using: sharedWithMe(t.recordingId) }),
  ],
).enableRLS();

/** Summary lima lapis sebuah rekaman untuk satu brain. */
export const summaries = pgTable(
  "summaries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    layers: jsonb("layers").notNull(),
    quality: jsonb("quality"),
    model: text("model").notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    uniqueIndex("summaries_recording_brain_idx").on(t.recordingId, t.brainId),
    index("summaries_brain_id_idx").on(t.brainId),
    // Pemilik rekaman membaca semua versinya; anggota Collective Brain hanya versi brain itu (aturan 1 dan 7).
    pgPolicy("summaries_read", {
      for: "select",
      using: sql`${ownsRecording(t.recordingId)}
        or (${canReadBrain(t.brainId)} and exists (select 1 from brains b where b.id = ${t.brainId} and b.type = 'collective'))`,
    }),
    // Ditulis untuk brain yang boleh disunting, dan hanya untuk rekaman miliknya atau yang ada di brain itu.
    pgPolicy("summaries_write", {
      for: "insert",
      withCheck: sql`${canEditBrain(t.brainId)} and (${ownsRecording(t.recordingId)} or ${recordingInBrain(t.recordingId, t.brainId)})`,
    }),
    pgPolicy("summaries_update", {
      for: "update",
      using: sql`${canEditBrain(t.brainId)} and (${ownsRecording(t.recordingId)} or ${recordingInBrain(t.recordingId, t.brainId)})`,
      withCheck: sql`${canEditBrain(t.brainId)} and (${ownsRecording(t.recordingId)} or ${recordingInBrain(t.recordingId, t.brainId)})`,
    }),
    pgPolicy("summaries_delete", { for: "delete", using: sql`${ownsRecording(t.recordingId)} or ${canEditBrain(t.brainId)}` }),
  ],
).enableRLS();

/** Pemakaian AI per panggilan, untuk memantau biaya (docs/PLAN.md bagian 13). */
export const usageLog = pgTable(
  "usage_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    recordingId: uuid("recording_id").references(() => recordings.id, { onDelete: "set null" }),
    stage: text("stage").notNull(),
    model: text("model").notNull(),
    neurons: real("neurons"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    audioMs: integer("audio_ms"),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    index("usage_log_owner_created_idx").on(t.ownerId, t.createdAt),
    index("usage_log_recording_idx").on(t.recordingId),
    pgPolicy("usage_log_owner", {
      for: "all",
      using: sql`owner_id = ${currentUser}`,
      withCheck: sql`owner_id = ${currentUser}`,
    }),
  ],
).enableRLS();

/** Pembicara dalam satu rekaman dan nama yang diberikan pengguna (docs/PLAN.md bagian 19). */
export const recordingSpeakers = pgTable(
  "recording_speakers",
  {
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    speaker: integer("speaker").notNull(),
    name: text("name"),
    /** Ringkasan per pembicara: pokok, kekhawatiran, usulan, pertanyaan (bersumber). */
    summary: jsonb("summary"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.recordingId, t.speaker] }),
    pgPolicy("recording_speakers_owner", {
      for: "all",
      using: ownsRecording(t.recordingId),
      withCheck: ownsRecording(t.recordingId),
    }),
    pgPolicy("recording_speakers_member_read", { for: "select", using: sharedWithMe(t.recordingId) }),
  ],
).enableRLS();

export const recapStatus = pgEnum("recap_status", ["processing", "done", "failed"]);

/** Rekap suara satu rekaman (docs/PLAN.md bagian 20). */
export const recaps = pgTable(
  "recaps",
  {
    recordingId: uuid("recording_id")
      .primaryKey()
      .references(() => recordings.id, { onDelete: "cascade" }),
    status: recapStatus("status").notNull().default("processing"),
    script: jsonb("script"),
    r2Key: text("r2_key"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    durationMs: integer("duration_ms"),
    voice: text("voice"),
    error: text("error"),
    /** Waktu summary yang dipakai, untuk tahu kapan rekap perlu dibuat ulang. */
    summaryAt: timestamp("summary_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    pgPolicy("recaps_owner", {
      for: "all",
      using: ownsRecording(t.recordingId),
      withCheck: ownsRecording(t.recordingId),
    }),
  ],
).enableRLS();

// ─── Fase 2: summary tingkat brain ────────────────────────────────────────────

/** Summary gabungan seluruh rekaman di sebuah brain (docs/PLAN.md bagian 14, Fase 2). */
export const brainSummaries = pgTable(
  "brain_summaries",
  {
    brainId: uuid("brain_id")
      .primaryKey()
      .references(() => brains.id, { onDelete: "cascade" }),
    status: recapStatus("status").notNull().default("processing"),
    layers: jsonb("layers"),
    /** Rekaman yang ikut disusun, berurutan seperti nomor rujukan di `layers`. */
    recordingIds: jsonb("recording_ids").$type<string[]>().notNull().default([]),
    /** Summary rekaman terbaru yang dipakai, untuk tahu kapan perlu disusun ulang. */
    sourceAt: timestamp("source_at", { withTimezone: true }),
    model: text("model"),
    error: text("error"),
    ...timestamps,
  },
  (t) => [
    pgPolicy("brain_summaries_read", { for: "select", using: canReadBrain(t.brainId) }),
    pgPolicy("brain_summaries_write", { for: "insert", withCheck: canEditBrain(t.brainId) }),
    pgPolicy("brain_summaries_update", { for: "update", using: canEditBrain(t.brainId), withCheck: canEditBrain(t.brainId) }),
    pgPolicy("brain_summaries_delete", { for: "delete", using: canEditBrain(t.brainId) }),
  ],
).enableRLS();

/**
 * Kamus istilah per brain (docs/PLAN.md bagian 5): ejaan yang benar untuk nama dan istilah yang sering salah
 * dengar, dipakai sebagai petunjuk transkripsi. `aliases` memuat ejaan keliru yang pernah muncul.
 */
export const glossaryTerms = pgTable(
  "glossary_terms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    term: text("term").notNull(),
    aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
    meaning: text("meaning"),
    language: text("language"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("glossary_terms_brain_term_idx").on(t.brainId, sql`lower(${t.term})`),
    pgPolicy("glossary_terms_read", { for: "select", using: canReadBrain(t.brainId) }),
    pgPolicy("glossary_terms_write", { for: "insert", withCheck: canEditBrain(t.brainId) }),
    pgPolicy("glossary_terms_update", { for: "update", using: canEditBrain(t.brainId), withCheck: canEditBrain(t.brainId) }),
    pgPolicy("glossary_terms_delete", { for: "delete", using: canEditBrain(t.brainId) }),
  ],
).enableRLS();

/**
 * Penilaian pengguna atas sebuah summary (docs/PLAN.md bagian 5): "berguna" (1) atau "kurang" (-1) dengan
 * catatan singkat. Satu penilaian per pengguna per summary; menilai lagi menggantikan yang lama.
 */
export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
    recordingId: uuid("recording_id").references(() => recordings.id, { onDelete: "cascade" }),
    brainId: uuid("brain_id").references(() => brains.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    note: text("note"),
    /** Versi instruksi AI yang menghasilkan summary yang dinilai, untuk membandingkan perubahan instruksi. */
    promptVersion: text("prompt_version"),
    ...timestamps,
  },
  (t) => [
    check("feedback_rating_valid", sql`rating in (-1, 1)`),
    // Tepat satu sasaran: summary sebuah rekaman, atau summary gabungan sebuah brain.
    check("feedback_one_target", sql`(recording_id is null) <> (brain_id is null)`),
    uniqueIndex("feedback_owner_recording_idx").on(t.ownerId, t.recordingId).where(sql`recording_id is not null`),
    uniqueIndex("feedback_owner_brain_idx").on(t.ownerId, t.brainId).where(sql`brain_id is not null`),
    index("feedback_recording_idx").on(t.recordingId),
    index("feedback_brain_idx").on(t.brainId),
    pgPolicy("feedback_owner", {
      for: "all",
      using: sql`owner_id = ${currentUser}`,
      withCheck: sql`owner_id = ${currentUser}
        and (recording_id is null or exists (select 1 from recordings r where r.id = recording_id and r.owner_id = ${currentUser}))
        and (brain_id is null or ${canReadBrain(t.brainId)})`,
    }),
  ],
).enableRLS();

// ─── Fase 2: penggabungan konsep per brain (tahap 5) ─────────────────────────

/** Dimensi embedding `@cf/baai/bge-m3`. */
export const EMBEDDING_DIMENSIONS = 1024;


/** Konsep gabungan sebuah brain: satu baris untuk tiap gagasan, walau disebut dengan nama berbeda di rekaman. */
export const concepts = pgTable(
  "concepts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    definition: text("definition").notNull().default(""),
    /** Nama lain yang disatukan ke konsep ini. */
    aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("concepts_brain_name_idx").on(t.brainId, sql`lower(${t.name})`),
    pgPolicy("concepts_read", { for: "select", using: canReadBrain(t.brainId) }),
    pgPolicy("concepts_write", { for: "insert", withCheck: canEditBrain(t.brainId) }),
    pgPolicy("concepts_update", { for: "update", using: canEditBrain(t.brainId), withCheck: canEditBrain(t.brainId) }),
    pgPolicy("concepts_delete", { for: "delete", using: canEditBrain(t.brainId) }),
  ],
).enableRLS();

/** Rekaman mana yang menyebut sebuah konsep (bukti tingkat rekaman). */
export const conceptRecordings = pgTable(
  "concept_recordings",
  {
    conceptId: uuid("concept_id")
      .notNull()
      .references(() => concepts.id, { onDelete: "cascade" }),
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.conceptId, t.recordingId] }),
    index("concept_recordings_recording_idx").on(t.recordingId),
    pgPolicy("concept_recordings_read", {
      for: "select",
      using: sql`exists (select 1 from concepts c where c.id = concept_id and can_read_brain(c.brain_id))`,
    }),
    // Konsep di brain yang boleh disunting, dan rekaman yang memang ada di brain itu.
    pgPolicy("concept_recordings_write", {
      for: "insert",
      withCheck: sql`exists (select 1 from concepts c where c.id = concept_id
                             and can_edit_brain(c.brain_id) and recording_in_brain(${t.recordingId}, c.brain_id))`,
    }),
    pgPolicy("concept_recordings_delete", {
      for: "delete",
      using: sql`exists (select 1 from concepts c where c.id = concept_id and can_edit_brain(c.brain_id))`,
    }),
  ],
).enableRLS();

/** Hubungan antarkonsep gabungan sebuah brain, dibangun ulang dari peta tiap rekaman. */
export const relations = pgTable(
  "relations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    fromConcept: uuid("from_concept")
      .notNull()
      .references(() => concepts.id, { onDelete: "cascade" }),
    toConcept: uuid("to_concept")
      .notNull()
      .references(() => concepts.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    /** Jumlah rekaman yang menyebut hubungan ini. */
    support: integer("support").notNull().default(1),
  },
  (t) => [
    uniqueIndex("relations_unique_idx").on(t.brainId, t.fromConcept, t.toConcept, sql`lower(${t.label})`),
    index("relations_brain_idx").on(t.brainId),
    // Menghapus konsep ikut menghapus hubungannya dari kedua arah.
    index("relations_from_idx").on(t.fromConcept),
    index("relations_to_idx").on(t.toConcept),
    // Bacaan hubungan tersimpan terbatas, yang paling sering disebut lebih dulu (src/lib/concepts/store.ts).
    index("relations_brain_support_idx").on(t.brainId, t.support.desc().nullsFirst(), t.fromConcept, t.toConcept),
    pgPolicy("relations_read", { for: "select", using: canReadBrain(t.brainId) }),
    // Kedua ujung harus konsep di brain yang sama.
    pgPolicy("relations_write", {
      for: "insert",
      withCheck: sql`${canEditBrain(t.brainId)}
        and exists (select 1 from concepts c where c.id = from_concept and c.brain_id = relations.brain_id)
        and exists (select 1 from concepts c where c.id = to_concept and c.brain_id = relations.brain_id)`,
    }),
    pgPolicy("relations_delete", { for: "delete", using: canEditBrain(t.brainId) }),
  ],
).enableRLS();

/**
 * Status penyusunan summary sebuah rekaman untuk brain selain Main Brain (tahap 6 per brain). Hasilnya di
 * `summaries`; baris ini hanya mencatat sedang disusun atau gagal, seperti `brain_summaries`.
 */
export const summaryJobs = pgTable(
  "summary_jobs",
  {
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    status: recapStatus("status").notNull().default("processing"),
    error: text("error"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.recordingId, t.brainId] }),
    index("summary_jobs_brain_idx").on(t.brainId),
    pgPolicy("summary_jobs_read", { for: "select", using: canReadBrain(t.brainId) }),
    pgPolicy("summary_jobs_write", {
      for: "insert",
      withCheck: sql`${canEditBrain(t.brainId)} and ${recordingInBrain(t.recordingId, t.brainId)}`,
    }),
    pgPolicy("summary_jobs_update", {
      for: "update",
      using: canEditBrain(t.brainId),
      withCheck: sql`${canEditBrain(t.brainId)} and ${recordingInBrain(t.recordingId, t.brainId)}`,
    }),
    pgPolicy("summary_jobs_delete", { for: "delete", using: sql`${ownsRecording(t.recordingId)} or ${canEditBrain(t.brainId)}` }),
  ],
).enableRLS();

// ─── Fase 3: saran koneksi (docs/PLAN.md bagian 11) ──────────────────────────

/**
 * Embedding satu rekaman dari bahan netral (judul, bagian, poin kunci, konsep ekstraksi). Bahannya netral dan hasilnya
 * selalu sama, jadi siapa pun yang boleh membaca rekaman itu boleh menghitung dan menyimpannya.
 */
export const recordingEmbeddings = pgTable(
  "recording_embeddings",
  {
    recordingId: uuid("recording_id")
      .primaryKey()
      .references(() => recordings.id, { onDelete: "cascade" }),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
    model: text("model").notNull(),
    ...timestamps,
  },
  (t) => [
    pgPolicy("recording_embeddings_read", {
      for: "select",
      using: sql`${ownsRecording(t.recordingId)} or ${sharedWithMe(t.recordingId)}`,
    }),
    // Rekaman orang lain hanya boleh ditambahkan (tidak ditimpa) oleh editor/owner Collective Brain yang memuatnya.
    pgPolicy("recording_embeddings_write", {
      for: "insert",
      withCheck: sql`${ownsRecording(t.recordingId)} or can_enrich_recording(${t.recordingId})`,
    }),
    pgPolicy("recording_embeddings_update", {
      for: "update",
      using: ownsRecording(t.recordingId),
      withCheck: ownsRecording(t.recordingId),
    }),
    pgPolicy("recording_embeddings_delete", { for: "delete", using: ownsRecording(t.recordingId) }),
  ],
).enableRLS();

export const suggestionStatus = pgEnum("suggestion_status", ["pending", "accepted", "rejected"]);

/**
 * Saran "masukkan rekaman ini ke brain itu" untuk pemilik rekaman. Hanya pemiliknya yang melihat; penolakan disimpan
 * supaya saran yang sama tidak muncul lagi.
 */
export const linkSuggestions = pgTable(
  "link_suggestions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    score: real("score").notNull(),
    /** Topik bersama, ditulis AI. */
    topic: text("topic").notNull(),
    /** Alasan satu kalimat, ditulis AI. */
    reason: text("reason").notNull(),
    status: suggestionStatus("status").notNull().default("pending"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("link_suggestions_recording_brain_idx").on(t.recordingId, t.brainId),
    index("link_suggestions_owner_idx").on(t.ownerId, t.status),
    index("link_suggestions_brain_idx").on(t.brainId),
    pgPolicy("link_suggestions_owner", {
      for: "all",
      using: sql`owner_id = ${currentUser}`,
      withCheck: sql`owner_id = ${currentUser} and ${ownsRecording(t.recordingId)} and ${canEditBrain(t.brainId)}`,
    }),
  ],
).enableRLS();

// ─── Link berbagi publik (docs/PLAN.md bagian 27) ────────────────────────────

/** Yang boleh melihat dan mencabut link: pembuatnya, pemilik rekaman, dan pemilik brain untuk link versi brain. */
const manageShare = (t: { createdBy: unknown; recordingId: unknown; brainId: unknown }) =>
  sql`${t.createdBy} = ${currentUser} or ${ownsRecording(t.recordingId)} or (${t.brainId} is not null and ${isBrainOwner(t.brainId)})`;

/**
 * Link view only berbatas waktu berisi salinan summary dan peta pikiran sebuah rekaman. Hanya hash tokennya yang
 * disimpan. Pembukaan oleh penerima tanpa login lewat fungsi `open_share_link` (SECURITY DEFINER), bukan lewat
 * kebijakan di bawah (aturan 9 docs/PLAN.md bagian 6).
 */
export const shareLinks = pgTable(
  "share_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    /** `null`: summary dasar rekaman (hanya pemilik rekaman). Selain itu versi Collective Brain ini. */
    brainId: uuid("brain_id").references(() => brains.id, { onDelete: "cascade" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    /** SHA-256 (heks) dari token di URL; tokennya sendiri tidak pernah disimpan. */
    tokenHash: text("token_hash").notNull(),
    /**
     * Token terenkripsi AES-GCM dengan kunci Worker `SHARE_TOKEN_KEY`, supaya link bisa disalin lagi (bagian 31).
     * Kosong untuk link buatan kode lama, yang tidak bisa disalin lagi.
     */
    tokenCiphertext: text("token_ciphertext"),
    snapshot: jsonb("snapshot").notNull(),
    anonymized: boolean("anonymized").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    viewCount: integer("view_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("share_links_token_idx").on(t.tokenHash),
    index("share_links_recording_idx").on(t.recordingId),
    index("share_links_brain_idx").on(t.brainId),
    index("share_links_expires_idx").on(t.expiresAt),
    check("share_links_token_hash_valid", sql`token_hash ~ '^[0-9a-f]{64}$'`),
    check(
      "share_links_token_ciphertext_valid",
      sql`token_ciphertext is null or token_ciphertext ~ '^v1\\.[A-Za-z0-9_-]{16}\\.[A-Za-z0-9_-]{22,}$'`,
    ),
    // Paling lama 30 hari (bagian 27), dengan kelonggaran satu menit untuk selisih jam server.
    check("share_links_expiry_valid", sql`expires_at > created_at and expires_at <= created_at + interval '30 days 1 minute'`),
    check("share_links_snapshot_size", sql`pg_column_size(snapshot) <= 262144`),
    pgPolicy("share_links_read", { for: "select", using: manageShare(t) }),
    // Summary dasar hanya oleh pemilik rekaman; versi brain hanya Collective Brain yang memuat rekaman itu dan boleh
    // disunting pembuatnya (aturan 7: tanpa konteks pribadi). Batas waktu dihitung dari `now()`, bukan dari
    // `created_at` yang bisa diisi pembuat link sendiri.
    pgPolicy("share_links_create", {
      for: "insert",
      withCheck: sql`created_by = ${currentUser} and revoked_at is null and view_count = 0
        and created_at between now() - interval '1 minute' and now() + interval '1 minute'
        and expires_at <= now() + interval '30 days 1 minute' and (
        (brain_id is null and ${ownsRecording(t.recordingId)})
        or (brain_id is not null
            and exists (select 1 from brains b where b.id = brain_id and b.type = 'collective')
            and ${canEditBrain(t.brainId)} and ${recordingInBrain(t.recordingId, t.brainId)}))`,
    }),
    // Hanya kolom `revoked_at` yang boleh diubah (GRANT per kolom di migrasi).
    pgPolicy("share_links_revoke", { for: "update", using: manageShare(t), withCheck: manageShare(t) }),
    pgPolicy("share_links_delete", { for: "delete", using: manageShare(t) }),
  ],
).enableRLS();

/**
 * Suntingan mind map dan peta konsep (docs/PLAN.md bagian 35): satu baris per rekaman, versi summary (brain), dan jenis
 * peta. `version` naik setiap simpan; simpan mensyaratkan kunci masih dipegang dan `version` sama dengan yang dibaca
 * penyunting, jadi suntingan tidak pernah saling menimpa diam-diam.
 */
export const mapKind = pgEnum("map_kind", ["mindmap", "concept"]);

/**
 * Baca: pemilik rekaman, atau anggota Collective Brain untuk versi tim selama rekamannya masih ada di brain itu
 * (perbaikan release-gate bagian 35, migrasi 0033).
 */
const readMapEdit = (recordingId: unknown, brainId: unknown) =>
  sql`${ownsRecording(recordingId)}
    or (${canReadBrain(brainId)} and ${recordingInBrain(recordingId, brainId)}
        and exists (select 1 from brains b where b.id = ${brainId} and b.type = 'collective'))`;
/**
 * Tulis: pemilik rekaman untuk versi Main Brain dan Private Brain miliknya; editor dan pemilik Collective Brain untuk
 * versi tim, selama rekamannya ada di brain itu.
 */
const writeMapEdit = (recordingId: unknown, brainId: unknown) =>
  sql`${canEditBrain(brainId)} and (
    (${ownsRecording(recordingId)} and exists (select 1 from brains b where b.id = ${brainId} and b.type <> 'collective'))
    or (${recordingInBrain(recordingId, brainId)} and exists (select 1 from brains b where b.id = ${brainId} and b.type = 'collective')))`;

export const mapEdits = pgTable(
  "map_edits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recordingId: uuid("recording_id")
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    brainId: uuid("brain_id")
      .notNull()
      .references(() => brains.id, { onDelete: "cascade" }),
    kind: mapKind("kind").notNull(),
    doc: jsonb("doc").notNull(),
    version: integer("version").notNull().default(1),
    /** Sidik bahan AI yang menjadi dasar suntingan; berbeda dari sekarang berarti ada versi AI baru. */
    sourceHash: text("source_hash"),
    editedBy: text("edited_by").references(() => profiles.id, { onDelete: "set null" }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    lockedBy: text("locked_by").references(() => profiles.id, { onDelete: "set null" }),
    lockExpiresAt: timestamp("lock_expires_at", { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    uniqueIndex("map_edits_target_idx").on(t.recordingId, t.brainId, t.kind),
    index("map_edits_brain_id_idx").on(t.brainId),
    // Indeks FK ke profiles, supaya menghapus akun (on delete set null) tidak memindai seluruh tabel (bagian 36).
    index("map_edits_edited_by_idx").on(t.editedBy),
    index("map_edits_locked_by_idx").on(t.lockedBy),
    check("map_edits_doc_size", sql`octet_length(${t.doc}::text) <= 300000`),
    pgPolicy("map_edits_read", { for: "select", using: readMapEdit(t.recordingId, t.brainId) }),
    pgPolicy("map_edits_insert", { for: "insert", withCheck: writeMapEdit(t.recordingId, t.brainId) }),
    pgPolicy("map_edits_update", {
      for: "update",
      using: writeMapEdit(t.recordingId, t.brainId),
      withCheck: writeMapEdit(t.recordingId, t.brainId),
    }),
    pgPolicy("map_edits_delete", { for: "delete", using: writeMapEdit(t.recordingId, t.brainId) }),
  ],
).enableRLS();

/** Riwayat suntingan: satu salinan per sesi menyunting, paling banyak 10 per peta (bagian 35). */
export const mapEditVersions = pgTable(
  "map_edit_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editId: uuid("edit_id")
      .notNull()
      .references(() => mapEdits.id, { onDelete: "cascade" }),
    doc: jsonb("doc").notNull(),
    version: integer("version").notNull(),
    savedBy: text("saved_by").references(() => profiles.id, { onDelete: "set null" }),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("map_edit_versions_edit_idx").on(t.editId, t.savedAt),
    index("map_edit_versions_saved_by_idx").on(t.savedBy),
    pgPolicy("map_edit_versions_read", {
      for: "select",
      using: sql`exists (select 1 from map_edits e where e.id = ${t.editId})`,
    }),
    pgPolicy("map_edit_versions_write", {
      for: "insert",
      withCheck: sql`exists (select 1 from map_edits e where e.id = ${t.editId} and ${writeMapEdit(sql`e.recording_id`, sql`e.brain_id`)})`,
    }),
    pgPolicy("map_edit_versions_delete", {
      for: "delete",
      using: sql`exists (select 1 from map_edits e where e.id = ${t.editId} and ${writeMapEdit(sql`e.recording_id`, sql`e.brain_id`)})`,
    }),
  ],
).enableRLS();

/**
 * Hitungan pemakaian per pengguna per hari untuk batas harian (docs/PLAN.md bagian 39). Ditulis hanya lewat
 * `src/lib/quota/store.ts`. Tidak bisa dihapus pengguna, dan tidak berkurang saat rekaman dihapus.
 */
export const dailyUsage = pgTable(
  "daily_usage",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    /** Tanggal menurut waktu Jakarta. */
    day: date("day").notNull(),
    recordings: integer("recordings").notNull().default(0),
    aiRequests: integer("ai_requests").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.day] }),
    check("daily_usage_counts_valid", sql`recordings >= 0 and ai_requests >= 0`),
    pgPolicy("daily_usage_read", { for: "select", using: sql`owner_id = ${currentUser}` }),
    pgPolicy("daily_usage_insert", { for: "insert", withCheck: sql`owner_id = ${currentUser}` }),
    pgPolicy("daily_usage_update", {
      for: "update",
      using: sql`owner_id = ${currentUser}`,
      withCheck: sql`owner_id = ${currentUser}`,
    }),
  ],
).enableRLS();

/**
 * Pengelola aplikasi (docs/PLAN.md bagian 41). Superadmin diisi manual lewat `scripts/set-superadmin.mjs`; admin
 * diangkat superadmin lewat fungsi `admin_grant` (migrasi 0040), jadi tabel ini tidak ditulis langsung oleh aplikasi.
 * `admin_can(izin)` adalah fungsi SECURITY DEFINER yang membaca tabel ini untuk kebijakan tabel lain.
 */
export const adminRoles = pgTable(
  "admin_roles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    level: text("level").notNull(),
    /** Bidang yang boleh dikelola admin: `apps` dan `users`. Superadmin selalu boleh semuanya. */
    permissions: text("permissions").array().notNull().default(sql`'{}'::text[]`),
    grantedBy: text("granted_by"),
    ...timestamps,
  },
  () => [
    check("admin_roles_level_valid", sql`level in ('superadmin', 'admin')`),
    check("admin_roles_permissions_valid", sql`permissions <@ array['apps', 'users']::text[]`),
    pgPolicy("admin_roles_self_read", { for: "select", using: sql`user_id = ${currentUser}` }),
  ],
).enableRLS();

/**
 * Aplikasi lain yang boleh memakai Open API lewat OAuth (docs/PLAN.md bagian 41). Hanya admin dengan izin `apps` yang
 * membaca dan menulisnya. Secret hanya disimpan sebagai hash SHA-256; awalannya disimpan supaya bisa dikenali.
 */
export const apiClients = pgTable(
  "api_clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    /** `confidential`: punya server sendiri dan secret. `public`: aplikasi HP atau desktop tanpa secret (kelak). */
    clientType: text("client_type").notNull().default("confidential"),
    redirectUris: text("redirect_uris").array().notNull().default(sql`'{}'::text[]`),
    scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
    secretHash: text("secret_hash"),
    secretPrefix: text("secret_prefix"),
    status: text("status").notNull().default("active"),
    /** Batas rekaman baru per hari dari aplikasi ini untuk semua penggunanya. */
    dailyRecordingLimit: integer("daily_recording_limit").notNull().default(50),
    createdBy: text("created_by").references(() => profiles.id, { onDelete: "set null" }),
    ...timestamps,
  },
  () => [
    check("api_clients_type_valid", sql`client_type in ('confidential', 'public')`),
    check("api_clients_status_valid", sql`status in ('active', 'disabled')`),
    check("api_clients_scopes_valid", sql`scopes <@ array['recordings:write', 'recordings:read']::text[]`),
    check("api_clients_limit_valid", sql`daily_recording_limit between 0 and 10000`),
    check("api_clients_name_valid", sql`length(name) between 1 and 80`),
    pgPolicy("api_clients_admin", { for: "all", using: sql`admin_can('apps')`, withCheck: sql`admin_can('apps')` }),
  ],
).enableRLS();

/**
 * Izin OAuth pengguna untuk satu aplikasi (docs/PLAN.md bagian 41.2). Pengguna hanya membaca izinnya sendiri; menulis
 * lewat fungsi `oauth_authorize` dan `oauth_revoke_grant` (migrasi 0041).
 */
export const oauthGrants = pgTable(
  "oauth_grants",
  {
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => apiClients.id, { onDelete: "cascade" }),
    scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.clientId] }),
    index("oauth_grants_client_idx").on(t.clientId),
    pgPolicy("oauth_grants_self_read", { for: "select", using: sql`user_id = ${currentUser}` }),
  ],
).enableRLS();

/** Kode otorisasi sekali pakai (10 menit). Hanya hash-nya yang disimpan; tidak terbaca aplikasi. */
export const oauthCodes = pgTable(
  "oauth_codes",
  {
    codeHash: text("code_hash").primaryKey(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => apiClients.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    redirectUri: text("redirect_uri").notNull(),
    scopes: text("scopes").array().notNull(),
    codeChallenge: text("code_challenge").notNull(),
    /** Rangkaian token hasil kode ini; dicabut semua bila kodenya dipakai ulang. */
    familyId: uuid("family_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("oauth_codes_expires_idx").on(t.expiresAt),
    index("oauth_codes_client_idx").on(t.clientId),
    index("oauth_codes_user_idx").on(t.userId),
  ],
).enableRLS();

/** Token akses (1 jam) dan refresh (30 hari). Hanya hash-nya yang disimpan; tidak terbaca aplikasi. */
export const oauthTokens = pgTable(
  "oauth_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    kind: text("kind").notNull(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => apiClients.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    scopes: text("scopes").array().notNull(),
    familyId: uuid("family_id").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("oauth_tokens_kind_valid", sql`kind in ('access', 'refresh')`),
    index("oauth_tokens_family_idx").on(t.familyId),
    index("oauth_tokens_user_client_idx").on(t.userId, t.clientId),
    index("oauth_tokens_client_idx").on(t.clientId),
    index("oauth_tokens_expires_idx").on(t.expiresAt),
  ],
).enableRLS();

/**
 * Jumlah rekaman baru per aplikasi per hari (WIB), untuk batas harian aplikasi (docs/PLAN.md bagian 41.3). Tidak
 * berkurang saat rekaman dihapus. Hanya ditulis lewat fungsi `api_client_take_quota` (migrasi 0044).
 */
export const apiClientUsage = pgTable(
  "api_client_usage",
  {
    clientId: uuid("client_id")
      .notNull()
      .references(() => apiClients.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    recordings: integer("recordings").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.clientId, t.day] })],
).enableRLS();
