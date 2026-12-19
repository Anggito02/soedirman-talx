import { parseBody, userRoute } from "@/lib/api/route";
import { jsonError, jsonNoStore } from "@/lib/api/server";
import { getAccount } from "@/lib/account/bootstrap";
import { listBrains } from "@/lib/brains/queries";
import { createBrainSchema } from "@/lib/brains/schemas";
import { insertBrain } from "@/lib/brains/store";

/** Daftar brain pengguna: miliknya sendiri dan Collective Brain tempat ia menjadi anggota. */
export const GET = userRoute(async ({ user, db }) => {
  const { items } = await listBrains(db, user.id);
  return jsonNoStore(items);
});

/**
 * Membuat Private Brain atau Collective Brain baru (docs/PLAN.md bagian 14, Fase 2 dan 3). Collective Brain terikat
 * workspace pembuatnya. Main Brain dibuat otomatis, bukan lewat sini.
 */
export const POST = userRoute(async ({ request, user, db }) => {
  const parsed = await parseBody(request, createBrainSchema);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Data brain tidak lengkap.");
  const workspaceId = parsed.data.type === "collective" ? (await getAccount(db, user)).workspace.id : null;
  const id = await insertBrain(db, user.id, workspaceId, parsed.data);
  return Response.json({ id }, { status: 201 });
});
