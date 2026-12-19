import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { memberRoleSchema } from "@/lib/brains/schemas";
import { removeMember, setMemberRole } from "@/lib/brains/store";

/** Id pengguna berasal dari layanan login; dibatasi bentuknya supaya tidak dipakai untuk hal lain. */
const validUserId = (value: string) => value.length > 0 && value.length <= 128 && /^[A-Za-z0-9_-]+$/.test(value);

/** Mengubah peran anggota Collective Brain (hanya pemilik brain; dijaga Row Level Security). */
export const PATCH = userRoute<{ id: string; userId: string }>(async ({ request, params, user, db }) => {
  const { id, userId } = params;
  if (!isUuid(id) || !validUserId(userId)) return jsonError(404, "Anggota tidak ditemukan.");
  const parsed = await parseBody(request, memberRoleSchema);
  if (!parsed.success) return jsonError(400, "Peran tidak dikenal.");
  if (!(await setMemberRole(db, user.id, id, userId, parsed.data.role))) {
    return jsonError(404, "Anggota tidak ditemukan, atau hanya pemilik brain yang bisa mengubah peran.");
  }
  return Response.json({ role: parsed.data.role });
});

/** Mengeluarkan anggota (pemilik brain), atau keluar sendiri dari brain (anggota itu sendiri). */
export const DELETE = userRoute<{ id: string; userId: string }>(async ({ params, user, db }) => {
  const { id, userId } = params;
  if (!isUuid(id) || !validUserId(userId)) return jsonError(404, "Anggota tidak ditemukan.");
  if (!(await removeMember(db, user.id, id, userId))) return jsonError(404, "Anggota tidak ditemukan.");
  return new Response(null, { status: 204 });
});
