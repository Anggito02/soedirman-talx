/**
 * Segel versi AI peta (docs/PLAN.md bagian 38). Server menyusun sendiri versi AI mind map dan peta konsep saat halaman
 * dirender, lalu menyegel sidiknya dengan HMAC. Saat menyimpan, dokumen dianggap "sama dengan versi AI" (bukan
 * suntingan) hanya bila segel itu sah untuk rekaman, brain, dan jenis peta yang sama, dan sidik dokumen yang dikirim
 * cocok. Dengan begitu server tidak lagi memercayai tanda `asli` dari browser.
 *
 * Kunci HMAC diturunkan (HKDF) dari rahasia `SHARE_TOKEN_KEY`, terpisah dari kunci enkripsi token link berbagi.
 *
 * Segel juga terikat pada waktu summary disusun (`summaryAt`): setelah summary disusun ulang, segel versi AI lama
 * tidak berlaku lagi, jadi versi AI lama yang dikirim ulang tercatat sebagai suntingan (temuan LOW bagian 38).
 */
import { sourceHashOf } from "./mindmap-doc";
import type { MapKind } from "./edit-doc";

export interface AiSealTarget {
  recordingId: string;
  brainId: string;
  kind: MapKind;
  /** `created_at` summary sumber versi AI (ISO), dibaca server dari database saat menyegel dan saat memeriksa. */
  summaryAt: string;
}

/** Bukti versi AI yang dikirim penyunting bersama dokumen: sidik versi AI dan segel server untuknya. */
export interface AiProof {
  sidik: string;
  segel: string;
}

const INFO = new TextEncoder().encode("soedirman-talx/map-ai-seal/v2");

function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const normal = text.trim().replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normal + "=".repeat((4 - (normal.length % 4)) % 4));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Kunci HMAC dari rahasia 32 bita base64; `null` bila rahasia kosong atau salah bentuk (segel lalu tidak dibuat). */
export async function importAiSealKey(secret: string | undefined): Promise<CryptoKey | null> {
  if (!secret) return null;
  const raw = fromBase64(secret);
  if (!raw || raw.length !== 32) return null;
  const base = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: INFO },
    base,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign", "verify"],
  );
}

const message = (target: AiSealTarget, hash: string) =>
  new TextEncoder().encode([target.recordingId, target.brainId, target.kind, target.summaryAt, hash].join("|"));

export async function sealAiHash(key: CryptoKey, target: AiSealTarget, hash: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, message(target, hash))));
}

/**
 * `true` bila `doc` sama persis dengan versi AI yang disegel server untuk target ini. Dokumen dibandingkan lewat sidik
 * JSON-nya apa adanya (urutan kunci ikut), jadi dokumen yang isinya sama tetapi disusun ulang dianggap suntingan.
 */
export async function isSealedAiDoc(key: CryptoKey | null, target: AiSealTarget, doc: unknown, proof: AiProof | undefined): Promise<boolean> {
  if (!key || !proof) return false;
  const signature = fromBase64(proof.segel);
  if (!signature) return false;
  const valid = await crypto.subtle.verify("HMAC", key, signature, message(target, proof.sidik));
  return valid && (await sourceHashOf(doc)) === proof.sidik;
}
