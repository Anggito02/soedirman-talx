import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { buildVersionAfterJoin } from "@/lib/brains/versions";
import { decideSuggestion } from "@/lib/connections/store";

const decisionSchema = z.object({ status: z.enum(["accepted", "rejected"]) });

/** Galat Row Level Security dari Postgres (kode 42501), juga bila dibungkus galat Drizzle. */
function isAccessDenied(cause: unknown): boolean {
  const chain = [cause, (cause as { cause?: unknown } | null)?.cause];
  return chain.some(
    (e) =>
      e instanceof Error &&
      ((e as Error & { code?: string }).code === "42501" || /row-level security/.test(e.message)),
  );
}

/**
 * Menerima atau menolak saran koneksi. Menerima memasukkan rekaman ke brain yang disarankan dalam transaksi yang sama
 * dengan perubahan status (aturan 4 tetap dijaga Row Level Security); untuk Collective Brain, versi timnya langsung
 * disusun. Penolakan disimpan supaya tidak disarankan lagi.
 */
export const PATCH = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Saran tidak ditemukan.");
  const parsed = await parseBody(request, decisionSchema);
  if (!parsed.success) return jsonError(400, "Pilih terima atau tolak.");

  let decided: { recordingId: string; brainId: string } | null;
  try {
    decided = await decideSuggestion(db, user.id, id, parsed.data.status);
  } catch (cause) {
    if (isAccessDenied(cause)) return jsonError(403, "Rekaman tidak bisa dimasukkan ke brain itu lagi.");
    console.error("putusan saran gagal", { suggestionId: id, error: cause instanceof Error ? cause.name : "unknown" });
    return jsonError(500, "Saran gagal diputuskan. Coba lagi.");
  }
  if (!decided) return jsonError(404, "Saran tidak ditemukan atau sudah diputuskan.");
  if (parsed.data.status === "rejected") return Response.json({ status: "rejected" });

  await buildVersionAfterJoin(db, user.id, decided.brainId, decided.recordingId);
  return Response.json({ status: "accepted", brainId: decided.brainId });
});
