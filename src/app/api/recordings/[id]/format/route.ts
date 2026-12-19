import { env } from "cloudflare:workers";
import { z } from "zod";
import { textGenerator } from "@/lib/ai/text";
import { AiProviderError } from "@/lib/ai/workers-ai";
import { readAsUser } from "@/lib/db/client";
import {
  buildKhusus,
  claimKhusus,
  hasFormat,
  hasMindMapMaterial,
  inRetryCooldown,
  keepOldContent,
  needsKhususUpgrade,
  releaseKhusus,
  releaseKhususWithCooldown,
  saveKhusus,
} from "@/lib/pipeline/format";
import { summarySchema } from "@/lib/pipeline/schemas";
import { loadExtractions, loadJob, loadSegmentSeqs, logUsage } from "@/lib/pipeline/store";
import { aiQuotaExceeded } from "@/lib/quota/route";
import { takeAiQuota } from "@/lib/quota/store";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/**
 * Menyusun bagian khusus per jenis sesi untuk rekaman yang diproses sebelum fitur ini ada (docs/PLAN.md bagian 23),
 * atau menyusun ulang bagian khusus lama supaya memuat bahan mind map per jenis sesi (bagian 33, potongan 3).
 * Hanya pemilik, hanya sekali (bila belum ada atau masih versi lama), dari hasil olahan yang tersimpan, tanpa
 * memproses ulang audio.
 * Satu panggilan AI di permintaan ini; klaim atomik sebelumnya mencegah panggilan ganda dari permintaan serentak.
 */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const db = databaseUrl();

  try {
    const statusRows = await readAsUser(
      db,
      user.id,
      (sql) => sql`select status from recordings where id = ${id} and owner_id = ${user.id}`,
    );
    const rec = z.array(z.object({ status: z.string() })).parse(statusRows)[0];
    if (!rec) return jsonError(404, "Rekaman tidak ditemukan.");
    if (rec.status !== "done") return jsonError(409, "Rekaman ini belum selesai diproses.");

    const job = await loadJob(db, user.id, id);
    if (!hasFormat(job.sessionType)) return jsonError(409, "Jenis sesi ini tidak punya bagian khusus.");
    const target = { recordingId: id, brainId: job.mainBrainId };
    const rows = await readAsUser(
      db,
      user.id,
      (sql) => sql`select layers from summaries where recording_id = ${id} and brain_id = ${job.mainBrainId}`,
    );
    const row = z.array(z.object({ layers: z.unknown() })).parse(rows)[0];
    const parsed = row ? summarySchema.safeParse(row.layers) : null;
    if (!parsed?.success) return jsonError(409, "Summary rekaman ini belum ada.");
    if (parsed.data.khusus && !needsKhususUpgrade(parsed.data.khusus)) return jsonError(409, "Bagian khusus rekaman ini sudah ada.");
    // Jeda setelah percobaan tanpa hasil (docs/PLAN.md bagian 33); klaim atomik di bawah juga memeriksanya.
    if (inRetryCooldown(row?.layers)) {
      return jsonError(429, "Percobaan sebelumnya belum menemukan bahan mind map. Coba lagi sekitar 10 menit lagi.");
    }

    if (!(await takeAiQuota(db, user.id))) return aiQuotaExceeded();
    if (!(await claimKhusus(db, user.id, target))) {
      return jsonError(409, "Bagian khusus sedang disusun. Muat ulang halaman sebentar lagi.");
    }
    try {
      const [extracted, validSeqs] = await Promise.all([loadExtractions(db, user.id, id), loadSegmentSeqs(db, user.id, id)]);
      if (extracted.length === 0) {
        await releaseKhusus(db, user.id, target);
        return jsonError(409, "Rekaman ini belum selesai diproses.");
      }
      const built = await buildKhusus(textGenerator(env), {
        sessionType: job.sessionType,
        title: job.title,
        parts: extracted,
        summary: parsed.data,
        validSeqs,
      });
      await logUsage(db, user.id, { recordingId: id, stage: "format-jenis", model: built.model, usage: built.usage });
      // Penyusunan ulang bagian khusus lama (release-gate 26 November 2026): tanpa bahan mind map yang bersumber, tidak
      // ada yang disimpan dan klaim dilepas dengan jeda, jadi pemilik bisa mencoba lagi setelah jedanya lewat. Bila ada,
      // isi lama yang kosong di hasil baru (mis. tabel tugas) dipertahankan.
      const old = parsed.data.khusus;
      if (old && !hasMindMapMaterial(built.khusus)) {
        await releaseKhususWithCooldown(db, user.id, target);
        return jsonError(422, "Model tidak menemukan bahan mind map yang bersumber. Bagian lama tetap dipakai; coba lagi nanti.");
      }
      const toSave = old ? keepOldContent(old, built.khusus) : built.khusus;
      if (!(await saveKhusus(db, user.id, target, toSave, { onlyIfMissing: true }))) {
        return jsonError(409, "Bagian khusus rekaman ini sudah ada.");
      }
      return Response.json({ status: "done" });
    } catch (cause) {
      await releaseKhusus(db, user.id, target).catch(() => undefined);
      throw cause;
    }
  } catch (cause) {
    console.error("bagian khusus gagal disusun", id, cause);
    if (cause instanceof AiProviderError && !cause.retryable) {
      return jsonError(502, "Model menyusun bagian khusus dalam bentuk yang tidak dikenali. Coba lagi.");
    }
    return jsonError(503, "Bagian khusus gagal disusun. Coba lagi beberapa saat lagi.");
  }
}
