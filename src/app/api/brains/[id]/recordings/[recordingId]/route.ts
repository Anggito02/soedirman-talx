import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { addRecording, removeRecording } from "@/lib/brains/store";
import { buildVersionAfterJoin } from "@/lib/brains/versions";

/**
 * Memasukkan rekaman ke brain. Aturan 4: hanya pemilik rekaman, ke brain yang boleh ia sunting (miliknya, atau
 * Collective Brain tempat ia `editor`/`owner`). Aman diulang. Untuk Collective Brain, summary versi brain itu
 * langsung disusun bila rekaman sudah selesai diproses (aturan 7: tanpa konteks pribadi).
 */
export const PUT = userRoute<{ id: string; recordingId: string }>(async ({ params, user, db }) => {
  const { id, recordingId } = params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  let added: boolean;
  try {
    added = await addRecording(db, user.id, id, recordingId);
  } catch {
    // Row Level Security menolak brain yang tidak boleh disunting atau rekaman milik orang lain, dan kunci asing
    // menolak yang tidak ada.
    return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  }
  if (added) await buildVersionAfterJoin(db, user.id, id, recordingId);
  return new Response(null, { status: 204 });
});

/**
 * Mengeluarkan rekaman dari brain (aturan 5): summary versi brain itu, status penyusunannya, keterkaitan konsepnya,
 * konsep yang hanya berasal darinya, dan summary brain yang memuatnya ikut terhapus. Boleh oleh pemilik rekaman
 * atau pemilik brain. Dari Main Brain hanya oleh pemilik rekaman (docs/PLAN.md bagian 30); summary dasarnya tetap.
 */
export const DELETE = userRoute<{ id: string; recordingId: string }>(async ({ params, user, db }) => {
  const { id, recordingId } = params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Brain atau rekaman tidak ditemukan.");
  if (!(await removeRecording(db, user.id, id, recordingId))) {
    return jsonError(404, "Rekaman tidak bisa dikeluarkan dari brain ini (kamu bukan pemilik rekaman maupun brain-nya).");
  }
  return new Response(null, { status: 204 });
});
