/** Secret aplikasi OAuth (docs/PLAN.md bagian 41): ditampilkan sekali, yang disimpan hanya hash SHA-256-nya. */

const SECRET_PREFIX = "stx_sec_";

function base64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface NewSecret {
  /** Ditampilkan sekali ke admin; tidak pernah disimpan. */
  secret: string;
  hash: string;
  /** Awalan yang disimpan supaya admin bisa mengenali secret mana yang dipakai. */
  prefix: string;
}

export async function newClientSecret(): Promise<NewSecret> {
  const secret = SECRET_PREFIX + base64url(crypto.getRandomValues(new Uint8Array(32)));
  return { secret, hash: await sha256Hex(secret), prefix: secret.slice(0, SECRET_PREFIX.length + 6) };
}
