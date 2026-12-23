import { describe, expect, it } from "vitest";
import { adminCan, clientInput, grantInput, isValidRedirectUri } from "./roles";
import { newClientSecret, sha256Hex } from "./secret";

describe("izin admin", () => {
  it("superadmin boleh semuanya, admin hanya bidangnya", () => {
    expect(adminCan({ level: "superadmin", permissions: [] }, "users")).toBe(true);
    expect(adminCan({ level: "superadmin", permissions: [] }, "superadmin")).toBe(true);
    expect(adminCan({ level: "admin", permissions: ["apps"] }, "apps")).toBe(true);
    expect(adminCan({ level: "admin", permissions: ["apps"] }, "users")).toBe(false);
    expect(adminCan({ level: "admin", permissions: ["apps", "users"] }, "superadmin")).toBe(false);
    expect(adminCan(null, "apps")).toBe(false);
  });
});

describe("alamat redirect", () => {
  it("https boleh, http hanya localhost, tanpa fragmen atau kredensial", () => {
    expect(isValidRedirectUri("https://app.contoh.com/callback")).toBe(true);
    expect(isValidRedirectUri("http://localhost:3000/cb")).toBe(true);
    expect(isValidRedirectUri("http://app.contoh.com/cb")).toBe(false);
    expect(isValidRedirectUri("https://app.contoh.com/cb#x")).toBe(false);
    expect(isValidRedirectUri("https://u:p@app.contoh.com/cb")).toBe(false);
    expect(isValidRedirectUri("javascript:alert(1)")).toBe(false);
    expect(isValidRedirectUri("bukan alamat")).toBe(false);
  });
});

describe("isian aplikasi", () => {
  const base = { name: "Aplikasi", redirectUris: ["https://a.test/cb"], scopes: ["recordings:read"], dailyRecordingLimit: 10 };
  it("menerima isian lengkap dan membuang duplikat", () => {
    const parsed = clientInput.parse({ ...base, redirectUris: ["https://a.test/cb", "https://a.test/cb"] });
    expect(parsed.redirectUris).toEqual(["https://a.test/cb"]);
    expect(parsed.description).toBe("");
  });
  it("menolak scope tak dikenal, alamat salah, batas di luar jangkauan, dan kunci lain", () => {
    expect(clientInput.safeParse({ ...base, scopes: ["admin"] }).success).toBe(false);
    expect(clientInput.safeParse({ ...base, redirectUris: ["http://a.test/cb"] }).success).toBe(false);
    expect(clientInput.safeParse({ ...base, dailyRecordingLimit: -1 }).success).toBe(false);
    expect(clientInput.safeParse({ ...base, secretHash: "x" }).success).toBe(false);
  });
  it("pengangkatan admin butuh email dan minimal satu bidang", () => {
    expect(grantInput.safeParse({ email: "a@b.co", permissions: ["users"] }).success).toBe(true);
    expect(grantInput.safeParse({ email: "a@b.co", permissions: [] }).success).toBe(false);
    expect(grantInput.safeParse({ email: "a@b.co", permissions: ["superadmin"] }).success).toBe(false);
  });
});

describe("secret aplikasi", () => {
  it("acak, berawalan, dan hash-nya cocok", async () => {
    const [a, b] = await Promise.all([newClientSecret(), newClientSecret()]);
    expect(a.secret).not.toBe(b.secret);
    expect(a.secret.startsWith("stx_sec_")).toBe(true);
    expect(a.secret.startsWith(a.prefix)).toBe(true);
    expect(a.hash).toBe(await sha256Hex(a.secret));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
