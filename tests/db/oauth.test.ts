import { neon } from "@neondatabase/serverless";
import { sql as dsql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { newClientSecret } from "@/lib/admin/secret";
import { withUser } from "@/lib/db/client";
import { pkceChallenge } from "@/lib/oauth/protocol";
import {
  authorize,
  exchangeCode,
  listConnectedApps,
  OAuthError,
  purgeOAuth,
  readClientInfo,
  refreshTokens,
  resolveAccessToken,
  revokeConnectedApp,
  revokeToken,
} from "@/lib/oauth/store";

/** Alur OAuth (docs/PLAN.md bagian 41.2) terhadap Neon sungguhan. */
const url = process.env.DATABASE_URL ?? "";
const run = `oauth-${Date.now()}`;
const nina = { id: `${run}-nina`, name: "Nina" };
const omar = { id: `${run}-omar`, name: "Omar" };
const redirectUri = "https://aplikasi.contoh.test/callback";
const verifier = "v".repeat(20) + "-._~" + "x".repeat(30);

let clientId = "";
let secret = "";

const code = (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (e instanceof OAuthError ? e.code : `galat: ${String(e)}`));

async function newCode(user = nina, challengeOf = verifier) {
  return authorize(url, user.id, {
    clientId,
    redirectUri,
    scopes: ["recordings:read"],
    codeChallenge: await pkceChallenge(challengeOf),
  });
}

describe.skipIf(!url)("OAuth", () => {
  beforeAll(async () => {
    await Promise.all([ensureAccount(url, nina), ensureAccount(url, omar)]);
    const created = await newClientSecret();
    secret = created.secret;
    const sql = neon(url);
    const [row] = await sql`insert into api_clients (name, redirect_uris, scopes, secret_hash, secret_prefix)
      values (${`Aplikasi ${run}`}, ${[redirectUri]}, ${["recordings:read", "recordings:write"]}, ${created.hash}, ${created.prefix})
      returning id`;
    clientId = row.id as string;
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from api_clients where id = ${clientId}`;
    await sql`delete from profiles where id like ${`${run}-%`}`;
  });

  it("keterangan publik aplikasi tanpa secret", async () => {
    const info = await readClientInfo(url, clientId);
    expect(info).toMatchObject({ name: `Aplikasi ${run}`, redirectUris: [redirectUri] });
    expect(JSON.stringify(info)).not.toContain("secret");
    expect(await readClientInfo(url, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("persetujuan menolak redirect atau scope di luar pendaftaran", async () => {
    const challenge = await pkceChallenge(verifier);
    expect(await code(authorize(url, nina.id, { clientId, redirectUri: "https://jahat.test/cb", scopes: ["recordings:read"], codeChallenge: challenge }))).toBe("invalid_request");
    expect(await code(authorize(url, nina.id, { clientId, redirectUri, scopes: ["admin"], codeChallenge: challenge }))).toBe("invalid_request");
    expect(await code(authorize(url, nina.id, { clientId, redirectUri, scopes: ["recordings:read"], codeChallenge: "pendek" }))).toBe("invalid_request");
  });

  it("kode ditukar sekali; secret, verifier, dan redirect harus cocok", async () => {
    const c = await newCode();
    const base = { code: c, clientId, clientSecret: secret, redirectUri, codeVerifier: verifier };
    expect(await code(exchangeCode(url, { ...base, clientSecret: "salah" }))).toBe("invalid_client");
    expect(await code(exchangeCode(url, { ...base, codeVerifier: "w".repeat(43) }))).toBe("invalid_grant");
    expect(await code(exchangeCode(url, { ...base, redirectUri: "https://aplikasi.contoh.test/lain" }))).toBe("invalid_grant");
    const tokens = await exchangeCode(url, base);
    expect(tokens.accessToken.startsWith("stx_at_")).toBe(true);
    expect(tokens.scopes).toEqual(["recordings:read"]);
    expect(await resolveAccessToken(url, tokens.accessToken)).toEqual({ userId: nina.id, clientId, scopes: ["recordings:read"] });

    // Kode dipakai ulang: ditolak, dan token hasil kode itu ikut dicabut.
    expect(await code(exchangeCode(url, base))).toBe("invalid_grant");
    expect(await resolveAccessToken(url, tokens.accessToken)).toBeNull();
  });

  it("kode kedaluwarsa ditolak", async () => {
    const c = await newCode();
    const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(c))).toString("hex");
    await neon(url)`update oauth_codes set expires_at = now() - interval '1 minute' where code_hash = ${hash}`;
    expect(await code(exchangeCode(url, { code: c, clientId, clientSecret: secret, redirectUri, codeVerifier: verifier }))).toBe("invalid_grant");
  });

  it("token refresh diputar; token lama yang dipakai lagi mencabut rangkaiannya", async () => {
    const first = await exchangeCode(url, { code: await newCode(), clientId, clientSecret: secret, redirectUri, codeVerifier: verifier });
    const second = await refreshTokens(url, { refreshToken: first.refreshToken, clientId, clientSecret: secret });
    expect(await resolveAccessToken(url, second.accessToken)).not.toBeNull();
    expect(await code(refreshTokens(url, { refreshToken: first.refreshToken, clientId, clientSecret: secret }))).toBe("invalid_grant");
    expect(await resolveAccessToken(url, second.accessToken)).toBeNull();
    expect(await code(refreshTokens(url, { refreshToken: second.refreshToken, clientId, clientSecret: secret }))).toBe("invalid_grant");
  });

  it("pencabutan token (RFC 7009) dan token tak dikenal", async () => {
    const t = await exchangeCode(url, { code: await newCode(), clientId, clientSecret: secret, redirectUri, codeVerifier: verifier });
    await revokeToken(url, { token: t.refreshToken, clientId, clientSecret: secret });
    expect(await resolveAccessToken(url, t.accessToken)).toBeNull();
    await revokeToken(url, { token: "stx_at_tidakada", clientId, clientSecret: secret });
    expect(await code(revokeToken(url, { token: t.accessToken, clientId, clientSecret: "salah" }))).toBe("invalid_client");
  });

  it("aplikasi terhubung terlihat oleh pemiliknya saja, dan pencabutan mematikan tokennya", async () => {
    const t = await exchangeCode(url, { code: await newCode(), clientId, clientSecret: secret, redirectUri, codeVerifier: verifier });
    expect((await listConnectedApps(url, nina.id)).map((a) => a.clientId)).toContain(clientId);
    expect(await listConnectedApps(url, omar.id)).toEqual([]);
    expect(await revokeConnectedApp(url, omar.id, clientId)).toBe(false);
    expect(await revokeConnectedApp(url, nina.id, clientId)).toBe(true);
    expect(await resolveAccessToken(url, t.accessToken)).toBeNull();
    expect(await code(refreshTokens(url, { refreshToken: t.refreshToken, clientId, clientSecret: secret }))).toBe("invalid_grant");
    expect(await listConnectedApps(url, nina.id)).toEqual([]);
  });

  it("akun nonaktif dan aplikasi nonaktif mematikan token", async () => {
    const t = await exchangeCode(url, { code: await newCode(omar), clientId, clientSecret: secret, redirectUri, codeVerifier: verifier });
    const sql = neon(url);
    await sql`update profiles set disabled_at = now() where id = ${omar.id}`;
    expect(await resolveAccessToken(url, t.accessToken)).toBeNull();
    await sql`update profiles set disabled_at = null where id = ${omar.id}`;
    expect(await resolveAccessToken(url, t.accessToken)).not.toBeNull();
    await sql`update api_clients set status = 'disabled' where id = ${clientId}`;
    expect(await resolveAccessToken(url, t.accessToken)).toBeNull();
    expect(await code(refreshTokens(url, { refreshToken: t.refreshToken, clientId, clientSecret: secret }))).toBe("invalid_client");
    await sql`update api_clients set status = 'active' where id = ${clientId}`;
  });

  it("scope yang dicabut admin langsung tidak berlaku, juga setelah refresh", async () => {
    const sql = neon(url);
    const t = await exchangeCode(url, {
      code: await authorize(url, nina.id, { clientId, redirectUri, scopes: ["recordings:read", "recordings:write"], codeChallenge: await pkceChallenge(verifier) }),
      clientId,
      clientSecret: secret,
      redirectUri,
      codeVerifier: verifier,
    });
    await sql`update api_clients set scopes = ${["recordings:read"]} where id = ${clientId}`;
    try {
      expect((await resolveAccessToken(url, t.accessToken))?.scopes).toEqual(["recordings:read"]);
      const next = await refreshTokens(url, { refreshToken: t.refreshToken, clientId, clientSecret: secret });
      expect(next.scopes).toEqual(["recordings:read"]);
      await sql`update api_clients set scopes = ${["recordings:write"]} where id = ${clientId}`;
      expect(await resolveAccessToken(url, next.accessToken)).toBeNull();
      expect(await code(refreshTokens(url, { refreshToken: next.refreshToken, clientId, clientSecret: secret }))).toBe("invalid_grant");
    } finally {
      await sql`update api_clients set scopes = ${["recordings:read", "recordings:write"]} where id = ${clientId}`;
    }
  });

  it("pembersihan harian menghapus kode dan token yang kedaluwarsa", async () => {
    const sql = neon(url);
    const t = await exchangeCode(url, { code: await newCode(), clientId, clientSecret: secret, redirectUri, codeVerifier: verifier });
    await sql`update oauth_tokens set expires_at = now() - interval '2 days' where client_id = ${clientId} and user_id = ${nina.id}`;
    await sql`update oauth_codes set expires_at = now() - interval '2 days' where client_id = ${clientId}`;
    expect(await purgeOAuth(url)).toBeGreaterThan(0);
    const [left] = await sql`select (select count(*)::int from oauth_tokens where client_id = ${clientId} and user_id = ${nina.id}) t,
                                    (select count(*)::int from oauth_codes where client_id = ${clientId}) c`;
    expect(left).toEqual({ t: 0, c: 0 });
    expect(await resolveAccessToken(url, t.accessToken)).toBeNull();
  });

  it("aplikasi tidak bisa membaca atau menulis kode dan token secara langsung", async () => {
    for (const statement of [dsql`select * from oauth_tokens`, dsql`select * from oauth_codes`, dsql`delete from oauth_grants`]) {
      await expect(withUser(url, nina.id, (tx) => tx.execute(statement))).rejects.toThrow();
    }
  });
});
