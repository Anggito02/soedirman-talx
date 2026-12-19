import { startBrainVersion } from "@/lib/brains/versions";
import { aiSuggestDeps } from "@/lib/connections/ai";
import { forgetOwnEmbedding } from "@/lib/connections/store";
import { suggestConnections } from "@/lib/connections/suggest";
import { BRAINS_PER_HOP, RESUMMARY_DONE } from "../chain";
import { collectiveBrainsToBuild, updateRecording } from "../store";
import { AI_STEP, DB_STEP, type StageContext } from "./context";

/** Menandai rekaman selesai, lalu menyusun versi Collective Brain dan mencari saran koneksi. */
export async function finishRecording(ctx: StageContext): Promise<void> {
  const { step, db, ownerId, recordingId, params, ai, text, handOff } = ctx;
  await step.do("selesai", DB_STEP, () => updateRecording(db, ownerId, recordingId, { status: "done", progress: null, error: null }));

  // Collective Brain yang dipilih sebelum rekaman selesai (mis. saat mulai merekam) menyusun versinya sekarang.
  // Kegagalannya tidak menggagalkan rekaman; versinya bisa disusun dari halaman rekaman. Paling banyak
  // BRAINS_PER_HOP per instance; sisanya di instance lanjutan (brain yang sudah dimulai tidak terdaftar lagi).
  let moreBrains = false;
  try {
    moreBrains = await step.do("versi-brain", DB_STEP, async () => {
      const pending = await collectiveBrainsToBuild(db, ownerId, recordingId);
      for (const brainId of pending.slice(0, BRAINS_PER_HOP)) {
        await startBrainVersion(db, ownerId, brainId, recordingId);
      }
      return pending.length > BRAINS_PER_HOP;
    });
  } catch (cause) {
    console.error("versi-brain gagal", { recordingId, error: cause instanceof Error ? cause.name : "unknown" });
  }
  if (moreBrains) {
    await handOff();
    return;
  }

  // Saran koneksi (bagian 11) dihitung setelah rekaman selesai; kegagalannya tidak menggagalkan rekaman. Rantai susun
  // ulang summary melewatinya, karena saran koneksi dihitung dari ekstraksi yang tidak berubah.
  if ((params.skipped ?? []).includes(RESUMMARY_DONE)) return;
  try {
    await step.do("saran-koneksi", AI_STEP, async () => {
      // Embedding lama (sebelum rekaman diproses ulang) dihapus supaya dihitung dari ekstraksi terbaru.
      await forgetOwnEmbedding(db, ownerId, recordingId);
      return suggestConnections(db, ownerId, recordingId, aiSuggestDeps(ai, text, db, ownerId, recordingId));
    });
  } catch (cause) {
    console.error("saran-koneksi gagal", { recordingId, error: cause instanceof Error ? cause.name : "unknown" });
  }
}
