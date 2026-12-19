import { env } from "cloudflare:workers";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { recaps } from "@/lib/db/schema";
import { withAiQuota } from "@/lib/quota/route";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Rekap yang "sedang dibuat" selama ini dianggap macet dan boleh dimulai ulang. */
const STALE_MS = 20 * 60_000;

const statusRow = z.object({
  status: z.enum(["processing", "done", "failed"]),
  error: z.string().nullable(),
  duration_ms: z.number().nullable(),
  updated_at: z.coerce.date(),
});

/** Status rekap suara, untuk dipantau halaman rekaman. */
export async function GET(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekap tidak ditemukan.");
  const rows = await readAsUser(
    databaseUrl(),
    user.id,
    (sql) => sql`select status, error, duration_ms, updated_at from recaps where recording_id = ${id}`,
  );
  if (!rows[0]) return jsonError(404, "Rekap tidak ditemukan.");
  const row = statusRow.parse(rows[0]);
  return Response.json(
    { status: row.status, error: row.error, durationMs: row.duration_ms },
    { headers: { "cache-control": "no-store" } },
  );
}

/** Membuat (atau membuat ulang) rekap suara dari summary terbaru (docs/PLAN.md bagian 20). */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  if (!env.GEMINI_API_KEY) return jsonError(503, "Layanan suara belum disiapkan.");

  const db = databaseUrl();
  const [state] = await readAsUser(
    db,
    user.id,
    (sql) => sql`select r.status as recording_status,
                        exists (select 1 from summaries s where s.recording_id = r.id) as has_summary,
                        (select status from recaps where recording_id = r.id) as recap_status,
                        (select updated_at from recaps where recording_id = r.id) as recap_updated_at
                 from recordings r where r.id = ${id} and r.owner_id = current_setting('app.user_id', true)`,
  ).then((rows) =>
    z
      .array(
        z.object({
          recording_status: z.string(),
          has_summary: z.boolean(),
          recap_status: z.string().nullable(),
          recap_updated_at: z.coerce.date().nullable(),
        }),
      )
      .parse(rows),
  );
  if (!state) return jsonError(404, "Rekaman tidak ditemukan.");
  if (state.recording_status !== "done" || !state.has_summary) {
    return jsonError(409, "Rekap bisa dibuat setelah ringkasan selesai.");
  }
  const busy =
    state.recap_status === "processing" &&
    state.recap_updated_at !== null &&
    Date.now() - state.recap_updated_at.getTime() < STALE_MS;
  if (busy) return jsonError(409, "Rekap sedang dibuat.");

  return withAiQuota(db, user.id, async () => {
    await withUser(db, user.id, (tx) =>
      tx
        .insert(recaps)
        .values({ recordingId: id, status: "processing" })
        .onConflictDoUpdate({ target: recaps.recordingId, set: { status: "processing", error: null } }),
    );
    await env.RECAP.create({ id: `${id}-rekap-${Date.now()}`, params: { recordingId: id, ownerId: user.id } });
    return Response.json({ status: "processing" }, { status: 202 });
  });
}
