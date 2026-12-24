import { ACCESS_TOKEN_SECONDS } from "./protocol";
import type { IssuedTokens, OAuthErrorCode } from "./store";

/** Balasan endpoint OAuth sesuai RFC 6749 bagian 5: JSON, tanpa cache. */
const NO_STORE = { "cache-control": "no-store", pragma: "no-cache" };

export function oauthError(code: OAuthErrorCode | "unsupported_grant_type", description: string): Response {
  const status = code === "invalid_client" ? 401 : 400;
  const headers: Record<string, string> = { ...NO_STORE };
  if (status === 401) headers["www-authenticate"] = 'Basic realm="soedirman-talx"';
  return Response.json({ error: code, error_description: description }, { status, headers });
}

export function tokenResponse(tokens: IssuedTokens): Response {
  return Response.json(
    {
      access_token: tokens.accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_SECONDS,
      refresh_token: tokens.refreshToken,
      scope: tokens.scopes.join(" "),
    },
    { headers: NO_STORE },
  );
}

/** Isian endpoint token: `application/x-www-form-urlencoded` (baku) atau JSON. */
export async function readForm(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") ?? "";
  const out: Record<string, string> = {};
  if (type.includes("application/json")) {
    const body: unknown = await request.json().catch(() => null);
    if (body && typeof body === "object") for (const [k, v] of Object.entries(body)) if (typeof v === "string") out[k] = v;
    return out;
  }
  const text = await request.text().catch(() => "");
  for (const [k, v] of new URLSearchParams(text)) out[k] = v;
  return out;
}

/** Identitas aplikasi dari `client_secret_basic` (header) atau `client_secret_post` (isian). */
export function clientCredentials(request: Request, form: Record<string, string>): { clientId: string; clientSecret: string } | null {
  const header = request.headers.get("authorization") ?? "";
  if (header.toLowerCase().startsWith("basic ")) {
    try {
      const decoded = atob(header.slice(6).trim());
      const split = decoded.indexOf(":");
      if (split < 0) return null;
      return { clientId: decodeURIComponent(decoded.slice(0, split)), clientSecret: decodeURIComponent(decoded.slice(split + 1)) };
    } catch {
      return null;
    }
  }
  return form.client_id && form.client_secret ? { clientId: form.client_id, clientSecret: form.client_secret } : null;
}
