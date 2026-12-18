import { getAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { brains } from "@/lib/db/schema";
import { listBrains } from "@/lib/brains/queries";
import { createBrainSchema } from "@/lib/brains/schemas";
import { databaseUrl, jsonError, requireUser } from "@/lib/recordings/server";

/** Daftar brain pengguna: miliknya sendiri dan Collective Brain tempat ia menjadi anggota. */
export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { items } = await listBrains(databaseUrl(), user.id);
  return Response.json(items, { headers: { "cache-control": "no-store" } });
}

/**
 * Membuat Private Brain atau Collective Brain baru (docs/PLAN.md bagian 14, Fase 2 dan 3). Collective Brain terikat
 * workspace pembuatnya. Main Brain dibuat otomatis, bukan lewat sini.
 */
export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const parsed = createBrainSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Data brain tidak lengkap.");
  const db = databaseUrl();
  const workspaceId = parsed.data.type === "collective" ? (await getAccount(db, user)).workspace.id : null;
  const [row] = await withUser(db, user.id, (tx) =>
    tx
      .insert(brains)
      .values({ ownerId: user.id, workspaceId, ...parsed.data })
      .returning({ id: brains.id }),
  );
  return Response.json({ id: row.id }, { status: 201 });
}
