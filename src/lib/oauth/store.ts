import { sql } from "drizzle-orm";
import { z } from "zod";
import { callAsAnonymous, readAsUser, withUser } from "@/lib/db/client";
import { newToken, hashToken, pkceChallenge } from "./protocol";

/**
 * Penyimpanan OAuth (docs/PLAN.md bagian 41.2). Semua pemeriksaan keamanan ada di fungsi database `oauth_*`; di sini
 * hanya membuat token acak, menghitung hash dan PKCE, dan menerjemahkan galatnya.
 */

export type OAuthErrorCode = "invalid_client" | "invalid_grant" | "invalid_request" | "access_denied";

export class OAuthError extends Error {
  constructor(readonly code: OAuthErrorCode) {
    super(code);
  }
}

function pgCode(error: unknown): string | null {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return null;
}

function rethrow(error: unknown): never {
  const code = pgCode(error);
  if (code === "UA401") throw new OAuthError("invalid_client");
  if (code === "UA400") throw new OAuthError("invalid_grant");
  if (code === "UA422") throw new OAuthError("invalid_request");
  if (code === "42501") throw new OAuthError("access_denied");
  throw error;
}

export interface ClientInfo {
  id: string;
  name: string;
  description: string;
  redirectUris: string[];
  scopes: string[];
}

const clientInfoRow = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  redirect_uris: z.array(z.string()),
  scopes: z.array(z.string()),
});

/** Keterangan publik aplikasi yang aktif, atau `null`. */
export async function readClientInfo(databaseUrl: string, clientId: string): Promise<ClientInfo | null> {
  const rows = await callAsAnonymous(databaseUrl, (q) => q`select * from oauth_client_info(${clientId}::uuid)`);
  const row = rows[0] === undefined ? null : clientInfoRow.parse(rows[0]);
  return row && { id: row.id, name: row.name, description: row.description, redirectUris: row.redirect_uris, scopes: row.scopes };
}

/** Pengguna menyetujui aplikasi; mengembalikan kode otorisasi (hanya hash-nya yang disimpan). */
export async function authorize(
  databaseUrl: string,
  userId: string,
  input: { clientId: string; redirectUri: string; scopes: string[]; codeChallenge: string },
): Promise<string> {
  const code = await newToken("stx_code_");
  const scopes = sql`array[${sql.join(input.scopes.map((s) => sql`${s}`), sql`, `)}]::text[]`;
  await withUser(databaseUrl, userId, (tx) =>
    tx.execute(sql`select oauth_authorize(${input.clientId}::uuid, ${input.redirectUri}, ${scopes}, ${code.hash}, ${input.codeChallenge})`),
  ).catch(rethrow);
  return code.token;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  scopes: string[];
}

const issuedRow = z.object({ user_id: z.string(), scopes: z.array(z.string()) });

/** Menukar kode otorisasi dengan token (grant `authorization_code`). */
export async function exchangeCode(
  databaseUrl: string,
  input: { code: string; clientId: string; clientSecret: string; redirectUri: string; codeVerifier: string },
): Promise<IssuedTokens> {
  const [access, refresh, codeHash, secretHash, challenge] = await Promise.all([
    newToken("stx_at_"),
    newToken("stx_rt_"),
    hashToken(input.code),
    hashToken(input.clientSecret),
    pkceChallenge(input.codeVerifier),
  ]);
  let rows: unknown[];
  try {
    rows = await callAsAnonymous(
      databaseUrl,
      (q) =>
        q`select * from oauth_exchange_code(${codeHash}, ${input.clientId}::uuid, ${secretHash}, ${input.redirectUri}, ${challenge}, ${access.hash}, ${refresh.hash})`,
    );
  } catch (error) {
    rethrow(error);
  }
  // Hasil kosong: kode atau token dipakai ulang dan rangkaiannya baru saja dicabut (migrasi 0042).
  if (rows[0] === undefined) throw new OAuthError("invalid_grant");
  const row = issuedRow.parse(rows[0]);
  return { accessToken: access.token, refreshToken: refresh.token, scopes: row.scopes };
}

/** Memutar token refresh (grant `refresh_token`). */
export async function refreshTokens(
  databaseUrl: string,
  input: { refreshToken: string; clientId: string; clientSecret: string },
): Promise<IssuedTokens> {
  const [access, refresh, oldHash, secretHash] = await Promise.all([
    newToken("stx_at_"),
    newToken("stx_rt_"),
    hashToken(input.refreshToken),
    hashToken(input.clientSecret),
  ]);
  let rows: unknown[];
  try {
    rows = await callAsAnonymous(
      databaseUrl,
      (q) => q`select * from oauth_refresh(${oldHash}, ${input.clientId}::uuid, ${secretHash}, ${access.hash}, ${refresh.hash})`,
    );
  } catch (error) {
    rethrow(error);
  }
  // Hasil kosong: kode atau token dipakai ulang dan rangkaiannya baru saja dicabut (migrasi 0042).
  if (rows[0] === undefined) throw new OAuthError("invalid_grant");
  const row = issuedRow.parse(rows[0]);
  return { accessToken: access.token, refreshToken: refresh.token, scopes: row.scopes };
}

/** RFC 7009: mencabut token beserta rangkaiannya. Token yang tidak dikenal tidak dianggap galat. */
export async function revokeToken(databaseUrl: string, input: { token: string; clientId: string; clientSecret: string }): Promise<void> {
  const [hash, secretHash] = await Promise.all([hashToken(input.token), hashToken(input.clientSecret)]);
  await callAsAnonymous(databaseUrl, (q) => q`select oauth_revoke_token(${hash}, ${input.clientId}::uuid, ${secretHash})`).catch(rethrow);
}

export interface AccessGrant {
  userId: string;
  clientId: string;
  scopes: string[];
}

const accessRow = z.object({ user_id: z.string(), client_id: z.string(), scopes: z.array(z.string()) });

/** Pemilik token akses yang masih sah, atau `null` (untuk API v1, tahap 3). */
export async function resolveAccessToken(databaseUrl: string, token: string): Promise<AccessGrant | null> {
  const hash = await hashToken(token);
  const rows = await callAsAnonymous(databaseUrl, (q) => q`select * from oauth_resolve_access(${hash})`);
  const row = rows[0] === undefined ? null : accessRow.parse(rows[0]);
  return row && { userId: row.user_id, clientId: row.client_id, scopes: row.scopes };
}

export interface ConnectedApp {
  clientId: string;
  name: string;
  description: string;
  scopes: string[];
  connectedAt: string;
}

const grantRow = z.object({
  client_id: z.string(),
  name: z.string(),
  description: z.string(),
  scopes: z.array(z.string()),
  created_at: z.coerce.date(),
});

/** Aplikasi yang diberi izin oleh pengguna ini. */
export async function listConnectedApps(databaseUrl: string, userId: string): Promise<ConnectedApp[]> {
  const rows = await readAsUser(databaseUrl, userId, (q) => q`select * from oauth_my_grants()`);
  return z
    .array(grantRow)
    .parse(rows)
    .map((r) => ({ clientId: r.client_id, name: r.name, description: r.description, scopes: r.scopes, connectedAt: r.created_at.toISOString() }));
}

/** Mencabut izin sebuah aplikasi beserta semua tokennya; `false` bila tidak ada izin yang aktif. */
export async function revokeConnectedApp(databaseUrl: string, userId: string, clientId: string): Promise<boolean> {
  return withUser(databaseUrl, userId, async (tx) => {
    const result = await tx.execute(sql`select oauth_revoke_grant(${clientId}::uuid) as found`);
    return z.object({ found: z.boolean() }).parse(result.rows[0]).found;
  });
}

/** Pembersihan harian (Cron): kode dan token yang kedaluwarsa lebih dari sehari lalu (migrasi 0044). */
export async function purgeOAuth(databaseUrl: string): Promise<number> {
  const rows = await callAsAnonymous(databaseUrl, (q) => q`select purge_oauth() as n`);
  return z.object({ n: z.number() }).parse(rows[0]).n;
}
