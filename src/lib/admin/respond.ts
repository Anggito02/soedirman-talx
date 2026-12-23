import { jsonError } from "@/lib/api/server";
import { AdminError } from "./store";

/** Balasan rute admin untuk galat yang sengaja dilempar database (docs/PLAN.md bagian 41); galat lain diteruskan. */
export function adminFailure(error: unknown): Response {
  if (!(error instanceof AdminError)) throw error;
  if (error.kind === "forbidden") return jsonError(403, "Kamu tidak punya izin untuk tindakan ini.");
  if (error.kind === "not_found") return jsonError(404, "Data tidak ditemukan.");
  return jsonError(409, "Tindakan ini tidak bisa dilakukan pada akun tersebut.");
}
