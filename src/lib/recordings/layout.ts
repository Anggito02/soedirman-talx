import { env } from "cloudflare:workers";

/**
 * Tata letak satu aliran hanya dipakai bila transkripsinya Deepgram (docs/PLAN.md bagian 19); bahasa Jawa dan Sunda
 * tetap Whisper, yang butuh potongan berdiri sendiri. Dipakai perekam web dan API v1.
 */
export function decideLayout(requested: "standalone" | "stream" | undefined, languageHint: string | null): "standalone" | "stream" {
  const deepgram = Boolean(env.DEEPGRAM_API_KEY) && languageHint !== "jv" && languageHint !== "su";
  return requested === "stream" && deepgram ? "stream" : "standalone";
}
