/**
 * Token link berbagi yang bisa disalin lagi (docs/PLAN.md bagian 31). Token disimpan terenkripsi AES-GCM dengan kunci
 * dari rahasia Worker `SHARE_TOKEN_KEY` (32 bita, base64). Id link dipakai sebagai data tambahan, jadi isi terenkripsi
 * yang dipindah ke baris lain gagal dibuka. Membuka link tetap lewat hash token, bukan lewat isi terenkripsi ini.
 */

const VERSION = "v1";
const IV_BYTES = 12;

/** Bentuk isi terenkripsi: `v1.<iv>.<sandi>`, keduanya base64url. Dicocokkan juga oleh CHECK di database. */
export const TOKEN_CIPHERTEXT_PATTERN = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const normal = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normal + "=".repeat((4 - (normal.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Kunci 32 bita acak dalam base64, untuk diisi ke `SHARE_TOKEN_KEY`. */
export function newShareTokenKey(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
}

/** `null` bila kunci kosong atau bukan 32 bita base64. */
export async function importShareTokenKey(secret: string | undefined): Promise<CryptoKey | null> {
  if (!secret) return null;
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = fromBase64(secret.trim());
  } catch {
    return null;
  }
  if (raw.length !== 32) return null;
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptShareToken(key: CryptoKey, linkId: string, token: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(linkId) },
    key,
    new TextEncoder().encode(token),
  );
  return `${VERSION}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(sealed))}`;
}

/** `null` bila bentuknya salah, kuncinya lain, atau isi terenkripsi bukan milik link ini. */
export async function decryptShareToken(key: CryptoKey, linkId: string, payload: string): Promise<string | null> {
  if (!TOKEN_CIPHERTEXT_PATTERN.test(payload)) return null;
  const [, iv, sealed] = payload.split(".");
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(iv), additionalData: new TextEncoder().encode(linkId) },
      key,
      fromBase64(sealed),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
