import { z } from "zod";
import { isSealedAiDoc } from "@/lib/maps/ai-seal";
import { aiSealKey } from "@/lib/maps/ai-seal-key";
import { MAP_KINDS } from "@/lib/maps/edit-doc";
import {
  acquireMapLock,
  currentSummaryAt,
  getMapEditVersionDoc,
  listMapEditVersions,
  releaseMapLock,
  renewMapLock,
  saveMapEdit,
  takeOverMapLock,
  type MapTarget,
} from "@/lib/maps/edit-store";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/**
 * Menyunting mind map dan peta konsep (docs/PLAN.md bagian 35). Satu rute untuk semua aksi, dibedakan `aksi`. Hak akses
 * ditegakkan Row Level Security tabel `map_edits`; rute ini hanya memvalidasi masukan dan menerjemahkan hasil.
 * "lepas" juga dikirim lewat `navigator.sendBeacon` saat tab ditutup.
 */
const target = { brainId: z.uuid(), kind: z.enum(MAP_KINDS) };
const bodySchema = z.discriminatedUnion("aksi", [
  z.object({ aksi: z.literal("kunci"), ...target, awal: z.unknown(), sidik: z.string().max(64).nullable() }),
  z.object({ aksi: z.literal("perpanjang"), ...target }),
  z.object({ aksi: z.literal("lepas"), ...target }),
  // `lepas`: simpan terakhir saat tab ditutup, lalu kunci dilepas.
  // `sidik`: suntingan diganti versi AI terbaru ("Ada versi AI baru"), jadi sidik bahannya ikut diperbarui.
  z.object({
    aksi: z.literal("simpan"),
    ...target,
    doc: z.unknown(),
    versi: z.number().int().min(1),
    lepas: z.boolean().optional(),
    sidik: z.string().max(64).optional(),
    // `ai`: bukti versi AI dari server (sidik dan segelnya). Dokumen yang sama dengan versi AI bersegel itu tidak
    // dianggap suntingan (docs/PLAN.md bagian 36 dan 38). Server tidak memercayai tanda dari browser.
    ai: z.object({ sidik: z.string().max(64), segel: z.string().max(100) }).optional(),
  }),
  z.object({ aksi: z.literal("ambil-alih"), ...target }),
  z.object({ aksi: z.literal("riwayat"), ...target }),
  z.object({ aksi: z.literal("buka-versi"), ...target, versiId: z.uuid() }),
]);

export async function POST(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const text = await request.text().catch(() => "");
  if (text.length > 400_000) return jsonError(413, "Peta terlalu besar untuk disimpan.");
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    // Ditangani validasi di bawah.
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return jsonError(400, "Permintaan menyunting peta tidak sah.");
  const body = parsed.data;
  const db = databaseUrl();
  const where: MapTarget = { recordingId: id, brainId: body.brainId, kind: body.kind };
  const noStore = { headers: { "cache-control": "no-store" } };

  switch (body.aksi) {
    case "kunci":
    case "ambil-alih": {
      const result =
        body.aksi === "kunci"
          ? await acquireMapLock(db, user.id, where, { doc: body.awal, sourceHash: body.sidik })
          : await takeOverMapLock(db, user.id, where);
      if (result.ok) return Response.json({ edit: result.edit }, noStore);
      if (result.reason === "locked") return Response.json({ terkunci: result.lockedBy ?? "" }, { status: 423, ...noStore });
      return jsonError(403, "Kamu tidak bisa menyunting peta ini.");
    }
    case "perpanjang":
      return (await renewMapLock(db, user.id, where))
        ? Response.json({ ok: true }, noStore)
        : jsonError(409, "Kunci menyunting sudah lepas. Buka penyunting lagi.");
    case "lepas":
      await releaseMapLock(db, user.id, where);
      return new Response(null, { status: 204 });
    case "simpan": {
      // Versi AI hanya diakui bila segelnya dibuat untuk summary yang berlaku sekarang.
      const summaryAt = body.ai ? await currentSummaryAt(db, user.id, where) : null;
      const asli = summaryAt ? await isSealedAiDoc(await aiSealKey(), { ...where, summaryAt }, body.doc, body.ai) : false;
      const result = await saveMapEdit(db, user.id, where, { doc: body.doc, baseVersion: body.versi, sourceHash: body.sidik, asli });
      if (body.lepas) await releaseMapLock(db, user.id, where);
      if (result.ok) return Response.json({ versi: result.version }, noStore);
      if (result.reason === "invalid") return jsonError(400, "Isi peta tidak sah.");
      if (result.reason === "version") return jsonError(409, "Peta ini sudah berubah di tempat lain. Muat ulang untuk melihat versi terbaru.");
      if (result.reason === "lock") return jsonError(409, "Kunci menyunting sudah lepas atau diambil alih. Muat ulang halaman.");
      return jsonError(403, "Kamu tidak bisa menyunting peta ini.");
    }
    case "riwayat":
      return Response.json({ versi: await listMapEditVersions(db, user.id, where) }, noStore);
    case "buka-versi": {
      const doc = await getMapEditVersionDoc(db, user.id, where, body.versiId);
      return doc ? Response.json({ doc }, noStore) : jsonError(404, "Versi ini tidak ditemukan.");
    }
  }
}
