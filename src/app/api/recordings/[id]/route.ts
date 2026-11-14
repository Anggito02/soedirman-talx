import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { recordings } from "@/lib/db/schema";
import { chunkPrefix, databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Status pemrosesan, untuk halaman rekaman yang memantau kemajuan. */
export async function GET(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const [row] = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .select({ status: recordings.status, progress: recordings.progress, error: recordings.error })
      .from(recordings)
      .where(eq(recordings.id, id)),
  );
  if (!row) return jsonError(404, "Rekaman tidak ditemukan.");
  return Response.json(row, { headers: { "cache-control": "no-store" } });
}

/** Menghapus rekaman beserta audio dan semua turunannya (docs/PLAN.md bagian 12). */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const deleted = await withUser(databaseUrl(), user.id, (tx) =>
    tx.delete(recordings).where(eq(recordings.id, id)).returning({ id: recordings.id }),
  );
  if (deleted.length === 0) return jsonError(404, "Rekaman tidak ditemukan.");
  // Audio dihapus setelah barisnya, supaya rekaman tidak pernah menunjuk ke audio yang sudah hilang.
  const prefix = chunkPrefix(user.id, id);
  let cursor: string | undefined;
  do {
    const page = await env.AUDIO.list({ prefix, cursor });
    if (page.objects.length > 0) await env.AUDIO.delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return new Response(null, { status: 204 });
}
