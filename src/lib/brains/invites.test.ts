import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { safeLocalPath, safeNextPath } from "@/lib/auth/next-path";
import { hashInviteToken, newInviteToken } from "./invites";

describe("token undangan Collective Brain", () => {
  it("berbentuk base64url 43 huruf dan selalu berbeda", () => {
    const a = newInviteToken();
    const b = newInviteToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it("hash-nya SHA-256 heksadesimal, sama dengan yang dihitung database", async () => {
    const token = newInviteToken();
    expect(await hashInviteToken(token)).toBe(createHash("sha256").update(token, "utf8").digest("hex"));
  });
});

describe("tujuan setelah masuk", () => {
  it("hanya menerima tautan undangan di situs ini", () => {
    const token = newInviteToken();
    expect(safeNextPath(`/undangan/${token}`)).toBe(`/undangan/${token}`);
    expect(safeNextPath("https://contoh.com/undangan/x")).toBeNull();
    expect(safeNextPath("//contoh.com")).toBeNull();
    expect(safeNextPath("/beranda")).toBeNull();
    expect(safeNextPath(undefined)).toBeNull();
    expect(safeNextPath([`/undangan/${token}`])).toBe(`/undangan/${token}`);
  });
});

describe("kembali setelah sesi diperbarui", () => {
  it("hanya ke jalur di situs ini", () => {
    expect(safeLocalPath("/rekaman/abc?brain=x")).toBe("/rekaman/abc?brain=x");
    expect(safeLocalPath("//contoh.com")).toBe("/beranda");
    expect(safeLocalPath("/\\contoh.com")).toBe("/beranda");
    expect(safeLocalPath("https://contoh.com")).toBe("/beranda");
    expect(safeLocalPath(null)).toBe("/beranda");
  });
});

