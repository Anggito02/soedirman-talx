import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { apiClients } from "@/lib/db/schema";
import { adminRoleRow, type AdminPermission, type AdminRole, type ClientInput } from "./roles";
import { newClientSecret } from "./secret";

/**
 * Data halaman admin (docs/PLAN.md bagian 41). Semua lewat `readAsUser`/`withUser`; hak akses dijaga database:
 * kebijakan `api_clients` memanggil `admin_can('apps')`, dan data pengguna hanya lewat fungsi SECURITY DEFINER yang
 * memeriksa izin sendiri dan tidak mengembalikan isi rekaman.
 */

export type AdminErrorKind = "forbidden" | "not_found" | "conflict";

export class AdminError extends Error {
  constructor(readonly kind: AdminErrorKind) {
    super(kind);
  }
}

function pgCode(error: unknown): string | null {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return null;
}

/** Menerjemahkan galat yang sengaja dilempar fungsi admin di database; galat lain diteruskan. */
function rethrow(error: unknown): never {
  const code = pgCode(error);
  if (code === "42501") throw new AdminError("forbidden");
  if (code === "UA404") throw new AdminError("not_found");
  if (code === "UA409") throw new AdminError("conflict");
  throw error;
}

export async function readAdminRole(databaseUrl: string, userId: string): Promise<AdminRole | null> {
  const rows = await readAsUser(databaseUrl, userId, (q) => q`select level, permissions from admin_roles where user_id = ${userId}`);
  return rows[0] === undefined ? null : adminRoleRow.parse(rows[0]);
}

// ---------- Pengguna ----------

export const USERS_PER_PAGE = 25;

const userRow = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  created_at: z.coerce.date(),
  disabled_at: z.coerce.date().nullable(),
  admin_level: z.enum(["superadmin", "admin"]).nullable(),
  recordings_today: z.number(),
  ai_requests_today: z.number(),
  recordings_total: z.coerce.number(),
  last_recording_at: z.coerce.date().nullable(),
  total_count: z.coerce.number(),
});

export interface AdminUser {
  id: string;
  name: string;
  email: string | null;
  createdAt: string;
  disabledAt: string | null;
  adminLevel: "superadmin" | "admin" | null;
  recordingsToday: number;
  aiRequestsToday: number;
  recordingsTotal: number;
  lastRecordingAt: string | null;
}

export async function listUsers(
  databaseUrl: string,
  userId: string,
  search: string,
  page: number,
): Promise<{ users: AdminUser[]; total: number }> {
  const offset = (Math.max(page, 1) - 1) * USERS_PER_PAGE;
  let rows: unknown[];
  try {
    rows = await readAsUser(databaseUrl, userId, (q) => q`select * from admin_users(${search.trim()}, ${USERS_PER_PAGE}, ${offset})`);
  } catch (error) {
    rethrow(error);
  }
  const parsed = z.array(userRow).parse(rows);
  return {
    total: parsed[0]?.total_count ?? 0,
    users: parsed.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      createdAt: r.created_at.toISOString(),
      disabledAt: r.disabled_at?.toISOString() ?? null,
      adminLevel: r.admin_level,
      recordingsToday: r.recordings_today,
      aiRequestsToday: r.ai_requests_today,
      recordingsTotal: r.recordings_total,
      lastRecordingAt: r.last_recording_at?.toISOString() ?? null,
    })),
  };
}

export async function setUserDisabled(databaseUrl: string, userId: string, target: string, disabled: boolean): Promise<void> {
  const found = await withUser(databaseUrl, userId, async (tx) => {
    const result = await tx.execute(sql`select admin_set_user_disabled(${target}, ${disabled}) as found`);
    return z.object({ found: z.boolean() }).parse(result.rows[0]).found;
  }).catch(rethrow);
  if (!found) throw new AdminError("not_found");
}

// ---------- Admin ----------

const adminListRow = z.object({
  user_id: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  level: z.enum(["superadmin", "admin"]),
  permissions: z.array(z.string()),
});

export interface AdminEntry {
  userId: string;
  name: string;
  email: string | null;
  level: "superadmin" | "admin";
  permissions: AdminPermission[];
}

export async function listAdmins(databaseUrl: string, userId: string): Promise<AdminEntry[]> {
  let rows: unknown[];
  try {
    rows = await readAsUser(databaseUrl, userId, (q) => q`select * from admin_list_admins()`);
  } catch (error) {
    rethrow(error);
  }
  return z
    .array(adminListRow)
    .parse(rows)
    .map((r) => ({
      userId: r.user_id,
      name: r.name,
      email: r.email,
      level: r.level,
      permissions: adminRoleRow.shape.permissions.parse(r.permissions),
    }));
}

export async function grantAdmin(databaseUrl: string, userId: string, email: string, permissions: AdminPermission[]): Promise<void> {
  await withUser(databaseUrl, userId, (tx) => tx.execute(sql`select admin_grant(${email}, array[${sql.join(permissions.map((p) => sql`${p}`), sql`, `)}]::text[])`)).catch(rethrow);
}

export async function revokeAdmin(databaseUrl: string, userId: string, target: string): Promise<void> {
  const found = await withUser(databaseUrl, userId, async (tx) => {
    const result = await tx.execute(sql`select admin_revoke(${target}) as found`);
    return z.object({ found: z.boolean() }).parse(result.rows[0]).found;
  }).catch(rethrow);
  if (!found) throw new AdminError("not_found");
}

// ---------- Aplikasi API ----------

export interface ApiClientInfo {
  id: string;
  name: string;
  description: string;
  clientType: "confidential" | "public";
  redirectUris: string[];
  scopes: string[];
  secretPrefix: string | null;
  status: "active" | "disabled";
  dailyRecordingLimit: number;
  createdAt: string;
}

const clientColumns = {
  id: apiClients.id,
  name: apiClients.name,
  description: apiClients.description,
  clientType: apiClients.clientType,
  redirectUris: apiClients.redirectUris,
  scopes: apiClients.scopes,
  secretPrefix: apiClients.secretPrefix,
  status: apiClients.status,
  dailyRecordingLimit: apiClients.dailyRecordingLimit,
  createdAt: apiClients.createdAt,
};

interface ClientRow {
  id: string;
  name: string;
  description: string;
  clientType: string;
  redirectUris: string[];
  scopes: string[];
  secretPrefix: string | null;
  status: string;
  dailyRecordingLimit: number;
  createdAt: Date;
}

function toInfo(row: ClientRow): ApiClientInfo {
  return {
    ...row,
    clientType: row.clientType === "public" ? "public" : "confidential",
    status: row.status === "disabled" ? "disabled" : "active",
    createdAt: row.createdAt.toISOString(),
  };
}

/** Daftar aplikasi. Tanpa izin `apps`, kebijakan database mengembalikan daftar kosong. */
export async function listClients(databaseUrl: string, userId: string): Promise<ApiClientInfo[]> {
  const rows = await withUser(databaseUrl, userId, (tx) => tx.select(clientColumns).from(apiClients).orderBy(apiClients.createdAt));
  return rows.map(toInfo);
}

/** Membuat aplikasi baru. Secret dikembalikan sekali saja dan tidak disimpan. */
export async function createClient(
  databaseUrl: string,
  userId: string,
  input: ClientInput,
): Promise<{ client: ApiClientInfo; secret: string }> {
  const secret = await newClientSecret();
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(apiClients)
      .values({ ...input, clientType: "confidential", secretHash: secret.hash, secretPrefix: secret.prefix, createdBy: userId })
      .returning(clientColumns),
  ).catch(forbiddenOnRls);
  return { client: toInfo(row), secret: secret.secret };
}

export async function updateClient(databaseUrl: string, userId: string, id: string, input: ClientInput): Promise<ApiClientInfo> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx.update(apiClients).set(input).where(eq(apiClients.id, id)).returning(clientColumns),
  ).catch(forbiddenOnRls);
  if (!row) throw new AdminError("not_found");
  return toInfo(row);
}

export async function setClientStatus(databaseUrl: string, userId: string, id: string, active: boolean): Promise<ApiClientInfo> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(apiClients)
      .set({ status: active ? "active" : "disabled" })
      .where(eq(apiClients.id, id))
      .returning(clientColumns),
  );
  if (!row) throw new AdminError("not_found");
  return toInfo(row);
}

/** Mengganti secret; secret lama langsung tidak berlaku. */
export async function rotateClientSecret(databaseUrl: string, userId: string, id: string): Promise<string> {
  const secret = await newClientSecret();
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(apiClients)
      .set({ secretHash: secret.hash, secretPrefix: secret.prefix })
      .where(and(eq(apiClients.id, id), eq(apiClients.clientType, "confidential")))
      .returning({ id: apiClients.id }),
  );
  if (!row) throw new AdminError("not_found");
  return secret.secret;
}

/** Sisipan yang ditolak kebijakan RLS berarti bukan admin aplikasi. */
function forbiddenOnRls(error: unknown): never {
  if (pgCode(error) === "42501") throw new AdminError("forbidden");
  throw error;
}
