import { env } from "cloudflare:workers";
import { z } from "zod";
import { aiRunner } from "@/lib/ai/workers-ai";
import { textGenerator } from "@/lib/ai/text";
import { aiSuggestDeps } from "@/lib/connections/ai";
import { listSuggestions } from "@/lib/connections/store";
import { suggestConnections } from "@/lib/connections/suggest";
import { readAsUser } from "@/lib/db/client";
import { aiQuotaExceeded } from "@/lib/quota/route";
import { takeAiQuota } from "@/lib/quota/store";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

const ownRow = z.object({ status: z.string() });

/**
 * Mencari saran koneksi untuk rekaman ini sekarang (docs/PLAN.md bagian 11), lalu mengembalikan saran yang menunggu.
 * Hanya pemilik rekaman: saran adalah ajakan memasukkan rekamannya sendiri ke brain lain (aturan 4).
 */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const db = databaseUrl();
  const rows = await readAsUser(
    db,
    user.id,
    (q) => q`select status from recordings where id = ${id} and owner_id = current_setting('app.user_id', true)`,
  );
  const own = ownRow.safeParse(rows[0]);
  if (!own.success) return jsonError(404, "Rekaman tidak ditemukan.");
  if (own.data.status !== "done") return jsonError(409, "Saran koneksi bisa dicari setelah rekaman selesai diproses.");
  if (!(await takeAiQuota(db, user.id))) return aiQuotaExceeded();
  try {
    const result = await suggestConnections(db, user.id, id, aiSuggestDeps(aiRunner(env.AI), textGenerator(env), db, user.id, id));
    return Response.json({ ...result, suggestions: await listSuggestions(db, user.id, id) });
  } catch (cause) {
    console.error("cari saran koneksi gagal", { recordingId: id, error: cause instanceof Error ? cause.name : "unknown" });
    return jsonError(502, "Saran koneksi gagal dicari. Coba lagi beberapa saat lagi.");
  }
}
