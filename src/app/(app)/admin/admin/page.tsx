import { AdminManager } from "@/components/admin/admin-manager";
import { requireAdmin } from "@/lib/admin/page";
import { listAdmins } from "@/lib/admin/store";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Admin")} — Soedirman-Talx` };
}

/** Pengangkatan admin dan izinnya, khusus superadmin (docs/PLAN.md bagian 41). */
export default async function AdminAdminPage() {
  const t = await getT();
  const { user, databaseUrl } = await requireAdmin("superadmin");
  const admins = await listAdmins(databaseUrl, user.id);
  return (
    <section aria-labelledby="daftar-admin" className="flex flex-col gap-4">
      <div>
        <h2 id="daftar-admin" className="text-xl font-bold text-nila-pekat">
          {t("Admin")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Angkat admin untuk bidang tertentu. Orang itu harus sudah pernah masuk ke Soedirman-Talx. Superadmin hanya bisa diubah lewat skrip di server.")}
        </p>
      </div>
      <AdminManager admins={admins} />
    </section>
  );
}
