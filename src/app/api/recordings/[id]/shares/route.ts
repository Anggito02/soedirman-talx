import { z } from "zod";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";
import { SHARE_DURATION_KEYS } from "@/lib/share/durations";
import { createShareLink, listShareLinks, ShareError } from "@/lib/share/store";

type Context = { params: Promise<{ id: string }> };

const createSchema = z.object({
  brainId: z.uuid().nullable(),
  duration: z.enum(SHARE_DURATION_KEYS),
  anonymize: z.boolean(),
});

/** Link berbagi aktif rekaman ini yang boleh dikelola pengguna (docs/PLAN.md bagian 27). */
export async function GET(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const links = await listShareLinks(databaseUrl(), user.id, id);
  return Response.json(links, { headers: { "cache-control": "no-store" } });
}

/** Membuat link view only. Tokennya hanya dikembalikan sekali di sini; database menyimpan hash-nya saja. */
export async function POST(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "Pilihan link tidak lengkap.");
  try {
    const link = await createShareLink(databaseUrl(), user.id, { recordingId: id, ...parsed.data });
    return Response.json(link, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (cause) {
    if (cause instanceof ShareError) return jsonError(cause.status, cause.message);
    throw cause;
  }
}
