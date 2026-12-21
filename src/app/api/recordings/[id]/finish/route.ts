import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { startPipeline } from "@/lib/recordings/server";
import { MAX_DURATION_MS } from "@/lib/recordings/limits";
import { finishUpload } from "@/lib/recordings/store";

const finishSchema = z.object({ durationMs: z.number().int().positive().max(MAX_DURATION_MS).nullable().optional() });

/** Menandai unggahan selesai dan memulai pemrosesan. Hanya berlaku sekali per rekaman. */
export const POST = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const parsed = await parseBody(request, finishSchema, {});
  if (!parsed.success) return jsonError(400, "Durasi rekaman tidak sah.");

  const outcome = await finishUpload(db, user.id, id, parsed.data.durationMs ?? null);
  if (outcome === "empty") return jsonError(409, "Belum ada audio yang di-upload.");
  if (outcome === "too-large") return jsonError(413, "Total audio rekaman ini terlalu besar.");
  if (outcome === "not-uploading") return jsonError(409, "Rekaman ini sudah diproses atau tidak ditemukan.");
  await startPipeline(id, user.id);
  return Response.json({ status: "queued" }, { status: 202 });
});
