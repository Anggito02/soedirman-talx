import { describe, expect, it } from "vitest";
import { newInviteToken } from "@/lib/brains/invites";
import {
  decryptShareToken,
  encryptShareToken,
  importShareTokenKey,
  newShareTokenKey,
  TOKEN_CIPHERTEXT_PATTERN,
} from "./token-crypto";

const linkA = "7f2c1f1e-0000-4000-8000-000000000001";
const linkB = "7f2c1f1e-0000-4000-8000-000000000002";

describe("token link berbagi terenkripsi", () => {
  it("token kembali utuh dengan kunci dan id link yang sama", async () => {
    const key = await importShareTokenKey(newShareTokenKey());
    if (!key) throw new Error("kunci tidak terbaca");
    const token = newInviteToken();
    const sealed = await encryptShareToken(key, linkA, token);
    expect(sealed).toMatch(TOKEN_CIPHERTEXT_PATTERN);
    expect(sealed).not.toContain(token);
    expect(await decryptShareToken(key, linkA, sealed)).toBe(token);
    // IV acak: token yang sama menghasilkan isi terenkripsi berbeda.
    expect(await encryptShareToken(key, linkA, token)).not.toBe(sealed);
  });

  it("isi terenkripsi yang dipindah ke link lain, kunci lain, atau rusak ditolak", async () => {
    const key = await importShareTokenKey(newShareTokenKey());
    const other = await importShareTokenKey(newShareTokenKey());
    if (!key || !other) throw new Error("kunci tidak terbaca");
    const sealed = await encryptShareToken(key, linkA, newInviteToken());
    expect(await decryptShareToken(key, linkB, sealed)).toBeNull();
    expect(await decryptShareToken(other, linkA, sealed)).toBeNull();
    expect(await decryptShareToken(key, linkA, `${sealed.slice(0, -2)}AA`)).toBeNull();
    expect(await decryptShareToken(key, linkA, "bukan-sandi")).toBeNull();
  });

  it("kunci kosong atau bukan 32 bita tidak dipakai", async () => {
    expect(await importShareTokenKey(undefined)).toBeNull();
    expect(await importShareTokenKey("")).toBeNull();
    expect(await importShareTokenKey(btoa("terlalu pendek"))).toBeNull();
    expect(await importShareTokenKey("!!bukan base64!!")).toBeNull();
  });
});
