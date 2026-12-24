import { databaseUrl, isUuid } from "@/lib/api/server";
import { clientCredentials, oauthError, readForm } from "@/lib/oauth/http";
import { OAuthError, revokeToken } from "@/lib/oauth/store";

/** Pencabutan token (RFC 7009, docs/PLAN.md bagian 41.2). Token yang tidak dikenal tetap dijawab 200. */
export async function POST(request: Request): Promise<Response> {
  const form = await readForm(request);
  const client = clientCredentials(request, form);
  if (!client || !isUuid(client.clientId)) return oauthError("invalid_client", "Client authentication failed.");
  if (!form.token) return oauthError("invalid_request", "token is required.");
  try {
    await revokeToken(databaseUrl(), { ...client, token: form.token });
  } catch (error) {
    if (error instanceof OAuthError && error.code === "invalid_client") return oauthError("invalid_client", "Client authentication failed.");
    throw error;
  }
  return new Response(null, { status: 200, headers: { "cache-control": "no-store" } });
}
