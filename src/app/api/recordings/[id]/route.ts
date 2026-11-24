import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { recordings } from "@/lib/db/schema";
import { dropBrainSummariesFor } from "@/lib/pipeline/brain-store";
import { chunkPrefix, databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

const statusRow = z.object({ status: z.string(), progress: z.string().nullable(), error: z.string().nullable(), stale: z.boolean() });

/** Status pemrosesan, untuk halaman rekaman yang memantau kemajuan. */
export async function GET(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  // Dibaca lewat satu permintaan HTTP: halaman memanggil ini tiap 5 detik selama rekaman diproses.
  const rows = await readAsUser(
    databaseUrl(),
    user.id,
    // `stale`: masih "diproses" tetapi tidak berubah lebih dari 45 menit; alur pemrosesan kemungkinan berhenti
    // (docs/PLAN.md bagian 26), jadi pemilik boleh memproses ulang. Ambangnya sama dengan `retry/route.ts`.
    (sql) => sql`select status, progress, error,
                        status in ('queued', 'transcribing', 'summarizing') and updated_at < now() - interval '45 minutes' as stale
                 from recordings where id = ${id}`,
  );
  const row = statusRow.safeParse(rows[0]);
  if (!row.success) return jsonError(404, "Rekaman tidak ditemukan.");
  return Response.json(row.data, { headers: { "cache-control": "no-store" } });
}

/** Menghapus rekaman beserta audio dan semua turunannya (docs/PLAN.md bagian 12). */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const deleted = await withUser(databaseUrl(), user.id, async (tx) => {
    // Turunan di semua brain (summary brain, konsep yang hanya berasal dari rekaman ini) dibersihkan lebih dulu.
    await dropBrainSummariesFor(tx, id);
    return tx.delete(recordings).where(eq(recordings.id, id)).returning({ id: recordings.id });
  });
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
