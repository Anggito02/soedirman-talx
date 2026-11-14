import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Skema Fase 0: akun, workspace, dan brain (docs/PLAN.md bagian 5).
 * Tabel rekaman dan hasil pemrosesan ditambahkan di Fase 1.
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
    ...timestamps,
  },
  () => [
    // Pengguna membaca, membuat, dan mengubah profilnya sendiri, tetapi tidak menghapusnya:
    // penghapusan akun berantai ke workspace, jadi kelak dilakukan lewat prosedur khusus.
    pgPolicy("profiles_self", { for: "select", using: sql`id = ${currentUser}` }),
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
    // Akses baca anggota collective brain ditambahkan di Fase 3 bersama tabel brain_members.
    pgPolicy("brains_owner", {
      for: "all",
      using: sql`owner_id = ${currentUser}`,
      withCheck: sql`owner_id = ${currentUser} and (workspace_id is null or is_workspace_member(workspace_id))`,
    }),
  ],
).enableRLS();
