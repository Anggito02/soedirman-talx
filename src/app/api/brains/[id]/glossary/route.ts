import { withUser } from "@/lib/db/client";
import { glossaryTerms } from "@/lib/db/schema";
import { listGlossary } from "@/lib/glossary/queries";
import { createTermSchema } from "@/lib/glossary/schemas";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Daftar istilah sebuah brain. */
export async function GET(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  return Response.json(await listGlossary(databaseUrl(), user.id, id), { headers: { "cache-control": "no-store" } });
}

/** Menambah istilah. Brain milik orang lain ditolak oleh Row Level Security. */
export async function POST(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = createTermSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Data istilah tidak valid.");
  const created = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .insert(glossaryTerms)
      .values({ brainId: id, ...parsed.data })
      .onConflictDoNothing()
      .returning({ id: glossaryTerms.id }),
  ).catch(() => null);
  if (created === null) return jsonError(404, "Brain tidak ditemukan.");
  if (created.length === 0) return jsonError(409, "Istilah ini sudah ada di kamus.");
  return Response.json({ id: created[0].id }, { status: 201 });
}
