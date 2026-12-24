import { databaseUrl, isUuid } from "@/lib/api/server";
import { clientCredentials, oauthError, readForm, tokenResponse } from "@/lib/oauth/http";
import { VERIFIER } from "@/lib/oauth/protocol";
import { exchangeCode, OAuthError, refreshTokens } from "@/lib/oauth/store";

/**
 * Endpoint token OAuth 2.0 (docs/PLAN.md bagian 41.2). Tanpa sesi: aplikasi masuk dengan client_id dan secret-nya.
 * Grant yang didukung: `authorization_code` (dengan PKCE S256) dan `refresh_token`.
 */
export async function POST(request: Request): Promise<Response> {
  const form = await readForm(request);
  const client = clientCredentials(request, form);
  if (!client || !isUuid(client.clientId)) return oauthError("invalid_client", "Client authentication failed.");
  try {
    if (form.grant_type === "authorization_code") {
      if (!form.code || !form.redirect_uri || !VERIFIER.test(form.code_verifier ?? "")) {
        return oauthError("invalid_request", "code, redirect_uri, and a valid code_verifier are required.");
      }
      const tokens = await exchangeCode(databaseUrl(), {
        ...client,
        code: form.code,
        redirectUri: form.redirect_uri,
        codeVerifier: form.code_verifier,
      });
      return tokenResponse(tokens);
    }
    if (form.grant_type === "refresh_token") {
      if (!form.refresh_token) return oauthError("invalid_request", "refresh_token is required.");
      return tokenResponse(await refreshTokens(databaseUrl(), { ...client, refreshToken: form.refresh_token }));
    }
    return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
  } catch (error) {
    if (!(error instanceof OAuthError)) throw error;
    if (error.code === "invalid_client") return oauthError("invalid_client", "Client authentication failed.");
    return oauthError("invalid_grant", "The code or refresh token is invalid, expired, or already used.");
  }
}
