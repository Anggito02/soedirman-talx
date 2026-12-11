import { env } from "cloudflare:workers";
import { importAiSealKey } from "./ai-seal";

/** Kunci segel versi AI peta dari rahasia Worker `SHARE_TOKEN_KEY` (docs/PLAN.md bagian 38). */
export function aiSealKey(): Promise<CryptoKey | null> {
  return importAiSealKey(env.SHARE_TOKEN_KEY);
}
