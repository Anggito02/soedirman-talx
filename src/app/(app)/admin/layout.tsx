import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { requireAdmin } from "@/lib/admin/page";
import { adminCan } from "@/lib/admin/roles";
import { getT } from "@/lib/i18n/server";

/** Kerangka halaman admin (docs/PLAN.md bagian 41): judul dan menu bagian yang boleh dikelola. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const t = await getT();
  const { role } = await requireAdmin();
  const sections = [
    { href: "/admin/aplikasi", label: t("Aplikasi API"), allowed: adminCan(role, "apps") },
    { href: "/admin/pengguna", label: t("Pengguna"), allowed: adminCan(role, "users") },
    { href: "/admin/admin", label: t("Admin"), allowed: adminCan(role, "superadmin") },
  ].filter((s) => s.allowed);
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-5 py-10 sm:px-8 lg:py-12">
      <div>
        <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{t("Admin")}</h1>
        <p className="mt-2 text-muted-foreground">
          {role.level === "superadmin" ? t("Kamu superadmin: semua bagian bisa dikelola.") : t("Kamu admin untuk bagian yang tampil di bawah.")}
        </p>
      </div>
      <AdminNav sections={sections.map(({ href, label }) => ({ href, label }))} />
      {children}
    </main>
  );
}
