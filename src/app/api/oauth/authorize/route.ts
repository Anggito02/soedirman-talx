import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { jsonError, jsonNoStore } from "@/lib/api/server";
import { authorizeParams, authorizeProblem, parseScopes, redirectWith } from "@/lib/oauth/protocol";
import { authorize, OAuthError, readClientInfo } from "@/lib/oauth/store";

const bodySchema = authorizeParams.extend({ decision: z.enum(["allow", "deny"]) });

/**
 * Jawaban pengguna di halaman persetujuan OAuth (docs/PLAN.md bagian 41.2). Mengembalikan alamat tujuan di aplikasi
 * pemanggil: dengan `code` bila diizinkan, atau `error=access_denied` bila ditolak. Hanya dari halaman sendiri.
 */
export const POST = userRoute(async ({ request, user, db }) => {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return jsonError(403, "Permintaan tidak valid.");
  const parsed = await parseBody(request, bodySchema);
  if (!parsed.success) return jsonError(400, "Permintaan tidak valid.");
  const params = parsed.data;
  const client = await readClientInfo(db, params.client_id);
  if (!client || !client.redirectUris.includes(params.redirect_uri)) return jsonError(400, "Aplikasi atau alamat kembali tidak dikenal.");
  const problem = authorizeProblem(params, client.scopes);
  if (problem) return jsonNoStore({ redirect: redirectWith(params.redirect_uri, { error: problem, state: params.state }) });
  if (params.decision === "deny") {
    return jsonNoStore({ redirect: redirectWith(params.redirect_uri, { error: "access_denied", state: params.state }) });
  }
  try {
    const code = await authorize(db, user.id, {
      clientId: client.id,
      redirectUri: params.redirect_uri,
      scopes: parseScopes(params.scope) ?? [],
      codeChallenge: params.code_challenge ?? "",
    });
    return jsonNoStore({ redirect: redirectWith(params.redirect_uri, { code, state: params.state }) });
  } catch (error) {
    if (error instanceof OAuthError) return jsonError(400, "Permintaan tidak valid.");
    throw error;
  }
});
