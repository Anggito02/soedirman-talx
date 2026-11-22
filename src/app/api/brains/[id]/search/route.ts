import { searchBrain } from "@/lib/search/brain-search";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Pencarian di dalam brain: transkrip, judul rekaman, dan konsep (hanya yang boleh dibaca pengguna). */
export async function GET(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 200);
  const result = await searchBrain(databaseUrl(), user.id, id, q);
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}
