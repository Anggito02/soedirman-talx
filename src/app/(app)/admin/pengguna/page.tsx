import { UserStatusButton } from "@/components/admin/user-status-button";
import { Pager } from "@/components/nav/pager";
import { SearchBox } from "@/components/nav/search-box";
import { requireAdmin } from "@/lib/admin/page";
import { adminCan } from "@/lib/admin/roles";
import { listUsers, USERS_PER_PAGE } from "@/lib/admin/store";
import { getT } from "@/lib/i18n/server";
import { hrefWith, pageCount, pageParam, queryParam } from "@/lib/paging";
import { formatDate, formatDateTime } from "@/lib/recordings/format";

type SearchParams = Record<string, string | string[] | undefined>;

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Pengguna")} — ${t("Admin")} — Soedirman-Talx` };
}

/**
 * Daftar pengguna untuk admin (docs/PLAN.md bagian 41): nama, email, dan pemakaian, tanpa isi rekaman siapa pun.
 */
export default async function AdminPenggunaPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getT();
  const { user, databaseUrl, role } = await requireAdmin("users");
  const params = await searchParams;
  const query = queryParam(params.q);
  const page = pageParam(params.halaman);
  const { users, total } = await listUsers(databaseUrl, user.id, query ?? "", page);
  const pages = pageCount(total, USERS_PER_PAGE);
  const superadmin = adminCan(role, "superadmin");

  return (
    <section aria-labelledby="pengguna" className="flex flex-col gap-4">
      <div>
        <h2 id="pengguna" className="text-xl font-bold text-nila-pekat">
          {t("Pengguna")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Pemakaian dihitung per hari (WIB). Admin tidak bisa membuka rekaman, transkrip, atau summary pengguna.")}
        </p>
      </div>
      <SearchBox label={t("Cari pengguna")} placeholder={t("Cari nama atau email")} />
      <p className="text-sm text-muted-foreground">{t("{n} pengguna", { n: total })}</p>
      {users.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-input bg-card px-6 py-8 text-muted-foreground">
          {query ? t("Tidak ada pengguna yang cocok dengan \"{kata}\".", { kata: query }) : t("Halaman ini kosong.")}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {users.map((u) => {
            const canToggle = u.id !== user.id && u.adminLevel !== "superadmin" && (u.adminLevel === null || superadmin);
            return (
              <li key={u.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-bold text-nila-pekat">
                    {u.name}
                    {u.adminLevel && (
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold">
                        {u.adminLevel === "superadmin" ? t("Superadmin") : t("Admin")}
                      </span>
                    )}
                    {u.disabledAt && (
                      <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">{t("Nonaktif")}</span>
                    )}
                  </p>
                  <p className="break-all text-sm text-muted-foreground">{u.email ?? t("Email tidak diketahui")}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("Terdaftar {tanggal}", { tanggal: formatDate(u.createdAt, t) })}
                    {" · "}
                    {t("{n} rekaman", { n: u.recordingsTotal })}
                    {u.lastRecordingAt && ` · ${t("terakhir {waktu}", { waktu: formatDateTime(u.lastRecordingAt, t) })}`}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {t("Hari ini: {rekaman} rekaman, {ai} permintaan AI", { rekaman: u.recordingsToday, ai: u.aiRequestsToday })}
                  </p>
                </div>
                {canToggle && <UserStatusButton userId={u.id} name={u.name} disabled={u.disabledAt !== null} />}
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} pageCount={pages} label={t("Halaman daftar pengguna")} hrefOf={(n) => hrefWith("/admin/pengguna", params, { halaman: n })} />
    </section>
  );
}
