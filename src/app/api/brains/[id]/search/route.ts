import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { searchBrain } from "@/lib/search/brain-search";

/** Pencarian di dalam brain: transkrip, judul rekaman, dan konsep (hanya yang boleh dibaca pengguna). */
export const GET = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 200);
  const result = await searchBrain(db, user.id, id, q);
  return jsonNoStore(result);
});
