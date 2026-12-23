import { notFound } from "next/navigation";
import { cache } from "react";
import { requirePageUser } from "@/lib/auth/page";
import { adminCan, type AdminPermission, type AdminRole } from "./roles";
import { readAdminRole } from "./store";

/** Peran admin pengguna yang sedang masuk, dibaca sekali per permintaan halaman. */
export const pageAdminRole = cache(async () => {
  const { user, databaseUrl } = await requirePageUser();
  return { user, databaseUrl, role: await readAdminRole(databaseUrl, user.id) };
});

/**
 * Halaman admin hanya untuk yang punya izinnya (docs/PLAN.md bagian 41). Selain itu 404, supaya keberadaan halaman ini
 * tidak terlihat. Izin sebenarnya tetap dijaga database.
 */
export async function requireAdmin(need: AdminPermission | "superadmin" | null = null) {
  const page = await pageAdminRole();
  if (!page.role || (need !== null && !adminCan(page.role, need))) notFound();
  return page as typeof page & { role: AdminRole };
}
