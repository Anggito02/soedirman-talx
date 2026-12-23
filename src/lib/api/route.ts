import type { z } from "zod";
import type { SessionUser } from "@/lib/auth/server";
import { isDisabledAccountError } from "@/lib/db/client";
import { databaseUrl, jsonError, requireUser } from "./server";

/**
 * Pembungkus rute API yang butuh login (docs/PLAN.md bagian 39). Pemeriksaan sesi ada di satu tempat, jadi rute baru
 * tidak bisa lupa memeriksanya; rute hanya memeriksa masukan, memanggil `src/lib`, dan menyusun balasan.
 */

type RouteParams = Record<string, string>;

export interface UserRouteInput<P> {
  request: Request;
  params: P;
  user: SessionUser;
  db: string;
}

export function userRoute<P extends RouteParams = RouteParams>(handler: (input: UserRouteInput<P>) => Promise<Response>) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    const user = await requireUser();
    if (user instanceof Response) return user;
    try {
      return await handler({ request, params: await context.params, user, db: databaseUrl() });
    } catch (error) {
      // Akun yang dinonaktifkan admin ditolak database (`set_app_user`), bukan galat server.
      if (isDisabledAccountError(error)) return jsonError(403, "Akun ini dinonaktifkan admin.");
      throw error;
    }
  };
}

/** Isi permintaan yang sudah divalidasi. Isi yang bukan JSON diperiksa sebagai `fallback`. */
export async function parseBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  fallback: unknown = null,
): Promise<z.ZodSafeParseResult<z.output<S>>> {
  return schema.safeParse(await request.json().catch(() => fallback));
}
