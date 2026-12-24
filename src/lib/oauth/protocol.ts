import { z } from "zod";
import { API_SCOPES, type ApiScope } from "@/lib/admin/roles";
import { sha256Hex } from "@/lib/admin/secret";

/**
 * Bagian OAuth 2.0 yang murni (docs/PLAN.md bagian 41.2): bentuk permintaan, token acak, dan PKCE. Tanpa database,
 * jadi bisa dites unit.
 */

export const ACCESS_TOKEN_SECONDS = 60 * 60;

function base64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Token acak 256 bit dengan awalan yang menandai jenisnya, beserta hash yang disimpan. */
export async function newToken(prefix: "stx_code_" | "stx_at_" | "stx_rt_"): Promise<{ token: string; hash: string }> {
  const token = prefix + base64url(crypto.getRandomValues(new Uint8Array(32)));
  return { token, hash: await sha256Hex(token) };
}

export { sha256Hex as hashToken };

/** PKCE S256: BASE64URL(SHA-256(code_verifier)). */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** `code_verifier` menurut RFC 7636: 43–128 huruf dari himpunan tanpa cadangan. */
export const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;

/** Daftar scope dari teks berpisah spasi; `null` bila kosong atau ada yang tidak dikenal. */
export function parseScopes(text: string | null | undefined): ApiScope[] | null {
  const list = [...new Set((text ?? "").split(" ").filter(Boolean))];
  if (list.length === 0 || !list.every((s): s is ApiScope => (API_SCOPES as readonly string[]).includes(s))) return null;
  return list;
}

/** Parameter halaman persetujuan `/oauth/authorize`. */
export const authorizeParams = z.object({
  response_type: z.string().optional(),
  client_id: z.string().uuid(),
  redirect_uri: z.string().min(1).max(2000),
  scope: z.string().max(500).optional(),
  state: z.string().max(500).optional(),
  code_challenge: z.string().optional(),
  code_challenge_method: z.string().optional(),
});
export type AuthorizeParams = z.infer<typeof authorizeParams>;

/** Galat yang dikirim balik ke aplikasi lewat `redirect_uri` (RFC 6749 bagian 4.1.2.1); `null` bila permintaan sah. */
export function authorizeProblem(params: AuthorizeParams, allowedScopes: readonly string[]): string | null {
  if (params.response_type !== "code") return "unsupported_response_type";
  const scopes = parseScopes(params.scope);
  if (!scopes || !scopes.every((s) => allowedScopes.includes(s))) return "invalid_scope";
  if (params.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(params.code_challenge ?? "")) return "invalid_request";
  return null;
}

/** Alamat kembali ke aplikasi dengan parameter tambahan; parameter yang sudah ada di `redirect_uri` dipertahankan. */
export function redirectWith(redirectUri: string, values: Record<string, string | undefined>): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(values)) if (value !== undefined) url.searchParams.set(key, value);
  return url.toString();
}
