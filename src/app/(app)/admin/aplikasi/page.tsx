import { ClientManager } from "@/components/admin/client-manager";
import { requireAdmin } from "@/lib/admin/page";
import { listClients } from "@/lib/admin/store";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Aplikasi API")} — ${t("Admin")} — Soedirman-Talx` };
}

/** Aplikasi yang boleh memakai Open API lewat OAuth (docs/PLAN.md bagian 41). */
export default async function AdminAplikasiPage() {
  const t = await getT();
  const { user, databaseUrl } = await requireAdmin("apps");
  const clients = await listClients(databaseUrl, user.id);
  return (
    <section aria-labelledby="aplikasi-api" className="flex flex-col gap-4">
      <div>
        <h2 id="aplikasi-api" className="text-xl font-bold text-nila-pekat">
          {t("Aplikasi API")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Aplikasi lain yang boleh merekam dan membaca intisari atas izin penggunanya. Pengguna menghubungkan akunnya sendiri; aplikasi hanya membaca rekaman yang dibuatnya.")}
        </p>
      </div>
      <ClientManager initial={clients} />
    </section>
  );
}
