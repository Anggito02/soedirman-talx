import { describe, expect, it } from "vitest";
import { safeLocalPath, safeNextPath } from "@/lib/auth/next-path";
import { clientCredentials, oauthError, readForm } from "./http";
import { authorizeParams, authorizeProblem, newToken, parseScopes, pkceChallenge, redirectWith, VERIFIER } from "./protocol";

describe("PKCE", () => {
  it("BASE64URL(SHA-256(verifier)) tanpa padding, sama dengan hitungan terpisah (Python hashlib)", async () => {
    expect(await pkceChallenge("dBjftJeZ4CVP-mJ92K9WGzVZOuKkxeAtvBc3S6lm8T4")).toBe("G38KsKipxZlusoIxI0cF5zDwjRh2ifS0nPubFYNIzF8");
  });
  it("verifier 43–128 huruf tanpa cadangan", () => {
    expect(VERIFIER.test("a".repeat(43))).toBe(true);
    expect(VERIFIER.test("a".repeat(42))).toBe(false);
    expect(VERIFIER.test("a".repeat(129))).toBe(false);
    expect(VERIFIER.test(`${"a".repeat(43)}/`)).toBe(false);
  });
});

describe("permintaan persetujuan", () => {
  const base = authorizeParams.parse({
    response_type: "code",
    client_id: "11111111-1111-4111-8111-111111111111",
    redirect_uri: "https://a.test/cb",
    scope: "recordings:read",
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    code_challenge_method: "S256",
  });
  it("sah bila semuanya cocok", () => {
    expect(authorizeProblem(base, ["recordings:read", "recordings:write"])).toBeNull();
  });
  it("menolak response_type, scope, dan PKCE yang salah", () => {
    expect(authorizeProblem({ ...base, response_type: "token" }, ["recordings:read"])).toBe("unsupported_response_type");
    expect(authorizeProblem({ ...base, scope: "recordings:write" }, ["recordings:read"])).toBe("invalid_scope");
    expect(authorizeProblem({ ...base, scope: "" }, ["recordings:read"])).toBe("invalid_scope");
    expect(authorizeProblem({ ...base, code_challenge_method: "plain" }, ["recordings:read"])).toBe("invalid_request");
    expect(authorizeProblem({ ...base, code_challenge: undefined }, ["recordings:read"])).toBe("invalid_request");
  });
  it("scope dipisah spasi, tanpa duplikat, hanya yang dikenal", () => {
    expect(parseScopes("recordings:read  recordings:read recordings:write")).toEqual(["recordings:read", "recordings:write"]);
    expect(parseScopes("recordings:read admin")).toBeNull();
  });
  it("alamat kembali mempertahankan parameter yang sudah ada", () => {
    expect(redirectWith("https://a.test/cb?x=1", { code: "c", state: "s&t" })).toBe("https://a.test/cb?x=1&code=c&state=s%26t");
    expect(redirectWith("https://a.test/cb", { error: "access_denied", state: undefined })).toBe("https://a.test/cb?error=access_denied");
  });
});

describe("token", () => {
  it("acak dan berawalan", async () => {
    const [a, b] = await Promise.all([newToken("stx_at_"), newToken("stx_at_")]);
    expect(a.token).not.toBe(b.token);
    expect(a.token.startsWith("stx_at_")).toBe(true);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("endpoint token", () => {
  it("membaca isian form dan JSON", async () => {
    const form = new Request("https://x.test", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=refresh_token&refresh_token=a%2Bb" });
    expect(await readForm(form)).toEqual({ grant_type: "refresh_token", refresh_token: "a+b" });
    const json = new Request("https://x.test", { method: "POST", headers: { "content-type": "application/json" }, body: '{"grant_type":"x","n":1}' });
    expect(await readForm(json)).toEqual({ grant_type: "x" });
  });
  it("kredensial dari header Basic atau isian", () => {
    const basic = new Request("https://x.test", { headers: { authorization: `Basic ${btoa("id:rah%3Asia")}` } });
    expect(clientCredentials(basic, {})).toEqual({ clientId: "id", clientSecret: "rah:sia" });
    expect(clientCredentials(new Request("https://x.test"), { client_id: "id", client_secret: "s" })).toEqual({ clientId: "id", clientSecret: "s" });
    expect(clientCredentials(new Request("https://x.test", { headers: { authorization: "Basic !!!" } }), {})).toBeNull();
    expect(clientCredentials(new Request("https://x.test"), { client_id: "id" })).toBeNull();
  });
  it("galat invalid_client 401 dengan WWW-Authenticate, galat lain 400", async () => {
    const r = oauthError("invalid_client", "x");
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("Basic");
    expect(oauthError("invalid_grant", "x").status).toBe(400);
    expect(await oauthError("invalid_grant", "x").json()).toEqual({ error: "invalid_grant", error_description: "x" });
  });
});

describe("tujuan setelah masuk", () => {
  it("menerima undangan dan halaman persetujuan, menolak yang lain", () => {
    expect(safeNextPath("/oauth/authorize?client_id=abc&redirect_uri=https%3A%2F%2Fa.test%2Fcb")).not.toBeNull();
    expect(safeNextPath("/oauth/authorize")).toBeNull();
    expect(safeNextPath("//jahat.test")).toBeNull();
    expect(safeNextPath("/oauth/authorize?x=<script>")).toBeNull();
    expect(safeNextPath("/beranda")).toBeNull();
    expect(safeNextPath("/oauth/authorize?scope=recordings%3Aread+recordings%3Awrite&state=a*b")).not.toBeNull();
  });
  it("pembaruan sesi kembali ke halaman persetujuan, bukan ke situs lain", () => {
    const consent = "/oauth/authorize?client_id=abc&scope=recordings:read+recordings:write&state=a*b";
    expect(safeLocalPath(consent)).toBe(consent);
    expect(safeLocalPath("//jahat.test/x")).toBe("/beranda");
    expect(safeLocalPath("/\\jahat.test")).toBe("/beranda");
    expect(safeLocalPath("https://jahat.test")).toBe("/beranda");
  });
});
