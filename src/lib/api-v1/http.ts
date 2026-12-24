import { databaseUrl } from "@/lib/api/server";
import type { ApiScope } from "@/lib/admin/roles";
import { isDisabledAccountError } from "@/lib/db/client";
import { resolveAccessToken, type AccessGrant } from "@/lib/oauth/store";

/**
 * Kerangka rute API v1 (docs/PLAN.md bagian 41.3): token akses OAuth di header Bearer, scope per rute, dan galat
 * RFC 9457. Semua kueri sesudahnya berjalan atas nama pemilik token, jadi Row Level Security tetap berlaku.
 */

export type ProblemCode =
  | "invalid_token"
  | "insufficient_scope"
  | "invalid_request"
  | "not_found"
  | "conflict"
  | "quota_exceeded"
  | "app_quota_exceeded"
  | "payload_too_large"
  | "length_required"
  | "unsupported_media"
  | "summary_unavailable"
  | "account_disabled";

const NO_STORE = { "cache-control": "no-store" };

/** Galat `application/problem+json`; `code` stabil untuk dibaca program, `detail` untuk manusia. */
export function problem(status: number, code: ProblemCode | string, detail: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ type: "about:blank", title: code, status, code, detail }), {
    status,
    headers: { "content-type": "application/problem+json", ...NO_STORE, ...headers },
  });
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(data, { status, headers: { ...NO_STORE, ...headers } });
}

export interface V1Input<P> {
  request: Request;
  params: P;
  grant: AccessGrant;
  db: string;
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? match[1] : null;
}

/** Rute API v1 dengan scope yang dibutuhkan. Token tidak sah: 401; scope kurang: 403 (RFC 6750). */
export function v1Route<P extends Record<string, string> = Record<string, string>>(
  scope: ApiScope,
  handler: (input: V1Input<P>) => Promise<Response>,
) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    const token = bearer(request);
    const db = databaseUrl();
    const grant = token ? await resolveAccessToken(db, token) : null;
    if (!grant) {
      return problem(401, "invalid_token", "Token akses tidak ada, kedaluwarsa, atau sudah dicabut.", {
        "www-authenticate": 'Bearer realm="soedirman-talx", error="invalid_token"',
      });
    }
    if (!grant.scopes.includes(scope)) {
      return problem(403, "insufficient_scope", `Token ini tidak punya izin ${scope}.`, {
        "www-authenticate": `Bearer realm="soedirman-talx", error="insufficient_scope", scope="${scope}"`,
      });
    }
    try {
      return await handler({ request, params: await context.params, grant, db });
    } catch (error) {
      if (isDisabledAccountError(error)) return problem(403, "account_disabled", "Akun ini dinonaktifkan admin.");
      throw error;
    }
  };
}
