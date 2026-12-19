import { getAccount } from "@/lib/account/bootstrap";
import { acceptInviteSchema } from "@/lib/brains/schemas";
import { acceptInvite } from "@/lib/brains/store";
import { databaseUrl, jsonError, requireUser } from "@/lib/api/server";

/**
 * Menerima tautan undangan Collective Brain: pengguna yang masuk menjadi anggota dengan peran undangan. Aman diulang.
 * Tidak memakai `userRoute`, karena formulir tanpa JavaScript dialihkan ke halaman masuk, bukan dibalas 401.
 */
export async function POST(request: Request) {
  // Formulir biasa (tombol ditekan sebelum JavaScript halaman siap) dibalas dengan pengalihan, bukan JSON.
  const fromForm = (request.headers.get("content-type") ?? "").startsWith("application/x-www-form-urlencoded");
  const user = await requireUser();
  if (user instanceof Response) return fromForm ? Response.redirect(new URL("/masuk", request.url), 303) : user;
  const input = fromForm
    ? { token: String((await request.formData().catch(() => null))?.get("token") ?? "") }
    : await request.json().catch(() => null);
  const parsed = acceptInviteSchema.safeParse(input);
  if (!parsed.success) return jsonError(400, "Link undangan tidak valid.");
  const db = databaseUrl();
  // Profil harus ada lebih dulu (pengguna yang baru mendaftar langsung membuka tautan undangan).
  await getAccount(db, user);
  try {
    const brainId = await acceptInvite(db, user.id, parsed.data.token);
    if (fromForm) return Response.redirect(new URL(`/brain/${brainId}`, request.url), 303);
    return Response.json({ brainId });
  } catch {
    if (fromForm) return Response.redirect(new URL(`/undangan/${parsed.data.token}`, request.url), 303);
    return jsonError(404, "Undangan tidak berlaku lagi. Minta link baru ke pemilik brain.");
  }
}
