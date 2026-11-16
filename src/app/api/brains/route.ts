import { withUser } from "@/lib/db/client";
import { brains } from "@/lib/db/schema";
import { listBrains } from "@/lib/brains/queries";
import { createBrainSchema } from "@/lib/brains/schemas";
import { databaseUrl, jsonError, requireUser } from "@/lib/recordings/server";

/** Daftar brain milik pengguna. */
export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  return Response.json(await listBrains(databaseUrl(), user.id), { headers: { "cache-control": "no-store" } });
}

/** Membuat Private Brain baru (docs/PLAN.md bagian 14, Fase 2). Main Brain dibuat otomatis, bukan lewat sini. */
export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const parsed = createBrainSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Data brain tidak lengkap.");
  const [row] = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .insert(brains)
      .values({ type: "private", ownerId: user.id, ...parsed.data })
      .returning({ id: brains.id }),
  );
  return Response.json({ id: row.id }, { status: 201 });
}
