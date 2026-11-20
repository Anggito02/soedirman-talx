/**
 * Token undangan Collective Brain (docs/PLAN.md bagian 14, Fase 3 potongan pertama). Token 32 byte acak dalam
 * base64url (43 huruf); database hanya menyimpan hash SHA-256 heksadesimalnya, sama dengan yang dihitung fungsi
 * `accept_brain_invite` dan `peek_brain_invite`.
 */

/** Undangan berlaku selama ini sejak dibuat. */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60_000;

export function newInviteToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hashInviteToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
