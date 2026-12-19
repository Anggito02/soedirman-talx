import { env } from "cloudflare:workers";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { brainSummaries } from "@/lib/db/schema";
import { loadBrainMembership, updateBrainSummary } from "@/lib/pipeline/brain-store";
import { withAiQuota } from "@/lib/quota/route";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Ringkasan yang "sedang disusun" selama ini dianggap macet (lebih lama dari waktu terburuk workflow, sekitar 31 menit) dan boleh dimulai ulang. */
const STALE_MS = 40 * 60_000;

const statusRow = z.object({
  status: z.enum(["processing", "done", "failed"]),
  error: z.string().nullable(),
  updated_at: z.coerce.date(),
});

/** Status summary brain, untuk dipantau halaman brain. */
export async function GET(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Ringkasan tidak ditemukan.");
  const rows = await readAsUser(
    databaseUrl(),
    user.id,
    (sql) => sql`select status, error, updated_at from brain_summaries where brain_id = ${id}`,
  );
  const row = statusRow.safeParse(rows[0]);
  if (!row.success) return jsonError(404, "Ringkasan tidak ditemukan.");
  return Response.json({ status: row.data.status, error: row.data.error }, { headers: { "cache-control": "no-store" } });
}

/** Menyusun (atau menyusun ulang) summary gabungan brain dari summary rekaman-rekamannya. */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");

  const db = databaseUrl();
  const source = await loadBrainMembership(db, user.id, id);
  if (!source) return jsonError(404, "Brain tidak ditemukan.");
  if (source.recordingIds.length === 0) {
    return jsonError(409, "Belum ada rekaman yang selesai diproses di brain ini.");
  }

  return withAiQuota(db, user.id, () => startBrainSummary(db, user.id, id));
}

async function startBrainSummary(db: string, userId: string, id: string): Promise<Response> {
  // Klaim atomik: hanya satu permintaan yang menang bila dua klik datang bersamaan.
  const claimed = await withUser(db, userId, (tx) =>
    tx
      .insert(brainSummaries)
      .values({ brainId: id, status: "processing" })
      .onConflictDoUpdate({
        target: brainSummaries.brainId,
        set: { status: "processing", error: null, updatedAt: new Date() },
        setWhere: sql`${brainSummaries.status} <> 'processing' or ${brainSummaries.updatedAt} < ${new Date(Date.now() - STALE_MS)}`,
      })
      .returning({ brainId: brainSummaries.brainId }),
  );
  if (claimed.length === 0) return jsonError(409, "Ringkasan sedang disusun.");

  try {
    await env.BRAIN.create({ id: `${id}-brain-${Date.now()}`, params: { brainId: id, ownerId: userId } });
  } catch {
    // Tanpa ini status "processing" macet dan tombol terkunci sampai batas waktu.
    await updateBrainSummary(db, userId, id, { status: "failed", error: "Penyusunan tidak bisa dimulai. Coba lagi." });
    return jsonError(502, "Penyusunan tidak bisa dimulai. Coba lagi.");
  }
  return Response.json({ status: "processing" }, { status: 202 });
}
