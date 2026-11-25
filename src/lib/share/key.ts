import { env } from "cloudflare:workers";
import { importShareTokenKey } from "./token-crypto";

/** Kunci enkripsi token link berbagi dari rahasia Worker; `null` bila belum diatur (docs/PLAN.md bagian 31). */
export function shareTokenKey(): Promise<CryptoKey | null> {
  return importShareTokenKey(env.SHARE_TOKEN_KEY);
}
