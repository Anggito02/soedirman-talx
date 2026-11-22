import { sql } from "drizzle-orm";
import { z } from "zod";
import { getAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { acceptInviteSchema } from "@/lib/brains/schemas";
import { databaseUrl, jsonError, requireUser } from "@/lib/recordings/server";

/**
 * Menerima tautan undangan Collective Brain: pengguna yang masuk menjadi anggota dengan peran undangan. Lewat fungsi
 * database `accept_brain_invite` karena calon anggota belum bisa membaca brain-nya. Aman diulang.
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
    const rows = await withUser(db, user.id, async (tx) => {
      const result = await tx.execute(sql`select accept_brain_invite(${parsed.data.token}) as brain_id`);
      return result.rows;
    });
    const row = z.object({ brain_id: z.string() }).parse(rows[0]);
    if (fromForm) return Response.redirect(new URL(`/brain/${row.brain_id}`, request.url), 303);
    return Response.json({ brainId: row.brain_id });
  } catch {
    if (fromForm) return Response.redirect(new URL(`/undangan/${parsed.data.token}`, request.url), 303);
    return jsonError(404, "Undangan tidak berlaku lagi. Minta link baru ke pemilik brain.");
  }
}
