import { sql } from "drizzle-orm";
import { pgEnum, pgPolicy, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/**
 * Skema Fase 0: akun, workspace, dan brain (docs/PLAN.md bagian 5).
 * Tabel rekaman dan hasil pemrosesan ditambahkan di Fase 1.
 *
 * Hak akses dijaga Row Level Security. Identitas pengguna dibaca dari
 * `app.user_id`, yang disetel per transaksi oleh `withUser` di ./client.ts.
 */

const currentUser = sql`current_setting('app.user_id', true)`;

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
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
    pgPolicy("profiles_self", { for: "all", using: sql`id = ${currentUser}`, withCheck: sql`id = ${currentUser}` }),
  ],
).enableRLS();

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    ...timestamps,
  },
  () => [
    pgPolicy("workspaces_member_read", {
      for: "select",
      using: sql`exists (select 1 from workspace_members m where m.workspace_id = workspaces.id and m.user_id = ${currentUser})`,
    }),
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
    // Hanya baris milik sendiri: kebijakan yang membaca tabel ini lagi akan berulang tanpa henti.
    pgPolicy("workspace_members_self_read", { for: "select", using: sql`user_id = ${currentUser}` }),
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
    // Aturan 2 di docs/PLAN.md bagian 6: Main dan Private Brain hanya untuk pemiliknya.
    // Akses anggota collective brain ditambahkan di Fase 3 bersama tabel brain_members.
    pgPolicy("brains_owner", {
      for: "all",
      using: sql`owner_id = ${currentUser}`,
      withCheck: sql`owner_id = ${currentUser}`,
    }),
  ],
).enableRLS();
