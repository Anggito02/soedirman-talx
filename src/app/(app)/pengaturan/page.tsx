import { cookies } from "next/headers";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { readAdminRole } from "@/lib/admin/store";
import { ConnectedApps } from "@/components/app/connected-apps";
import { listConnectedApps } from "@/lib/oauth/store";
import { InstallApp } from "@/components/app/install-app";
import { LanguageSettings } from "@/components/app/language-switch";
import { SummarySettings } from "@/components/app/summary-settings";
import { ThemeSettings } from "@/components/app/theme-settings";
import { requirePageUser } from "@/lib/auth/page";
import { readTheme, THEME_COOKIE } from "@/lib/theme/theme";
import { getT } from "@/lib/i18n/server";
import { readAutoSummary } from "@/lib/recordings/summary-request";
import { RecordingTabSettings } from "@/components/app/recording-tab-settings";
import { readRecordingTabs } from "@/lib/prefs/tabs-store";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Pengaturan")} — Soedirman-Talx` };
}

/**
 * Pengaturan pengguna (docs/PLAN.md bagian 22, 25, 29, dan 40): bahasa, summary otomatis, dan tab halaman rekaman (di
 * akun), tema (di perangkat), dan pemasangan di HP.
 */
export default async function PengaturanPage() {
  const t = await getT();
  const { user, databaseUrl } = await requirePageUser();
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  const [autoSummary, recordingTabs, adminRole, connectedApps] = await Promise.all([
    readAutoSummary(databaseUrl, user.id),
    readRecordingTabs(databaseUrl, user.id),
    readAdminRole(databaseUrl, user.id),
    listConnectedApps(databaseUrl, user.id),
  ]);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-10 sm:px-8 lg:py-12">
      <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{t("Pengaturan")}</h1>
      <section aria-labelledby="bahasa" className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
        <div>
          <h2 id="bahasa" className="text-xl font-bold text-nila-pekat">
            {t("Bahasa")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("Bahasa menu, tombol, dan pesan.")}</p>
        </div>
        <LanguageSettings />
      </section>
      <section aria-labelledby="tema" className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
        <div>
          <h2 id="tema" className="text-xl font-bold text-nila-pekat">
            {t("Tampilan")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("Mode terang atau gelap.")}</p>
        </div>
        <ThemeSettings initial={theme} />
      </section>
      <section aria-labelledby="summary" className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
        <div>
          <h2 id="summary" className="text-xl font-bold text-nila-pekat">
            {t("Summary")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("Kapan summary rekaman baru disusun.")}</p>
        </div>
        <SummarySettings initial={autoSummary} />
      </section>
      <section aria-labelledby="tab-rekaman" className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
        <div>
          <h2 id="tab-rekaman" className="text-xl font-bold text-nila-pekat">
            {t("Halaman rekaman")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("Pilih tab yang tampil di halaman rekaman.")}</p>
        </div>
        <RecordingTabSettings initial={recordingTabs} />
      </section>
      <section aria-labelledby="aplikasi" className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
        <div>
          <h2 id="aplikasi" className="text-xl font-bold text-nila-pekat">
            {t("Aplikasi di HP")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("Pasang ke layar utama supaya Soedirman-Talx terbuka seperti aplikasi, tanpa bilah browser.")}
          </p>
        </div>
        <InstallApp />
      </section>
      <section aria-labelledby="aplikasi-terhubung" className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
        <div>
          <h2 id="aplikasi-terhubung" className="text-xl font-bold text-nila-pekat">
            {t("Aplikasi terhubung")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("Aplikasi lain yang kamu izinkan merekam dan membaca intisari rekaman yang dibuatnya.")}</p>
        </div>
        <ConnectedApps initial={connectedApps} />
      </section>
      {adminRole && (
        <section aria-labelledby="admin" className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
          <div>
            <h2 id="admin" className="text-xl font-bold text-nila-pekat">
              {t("Admin")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("Kelola aplikasi API, pengguna, dan admin lain.")}</p>
          </div>
          <div>
            <Button variant="outline" className="h-10 px-4" render={<Link href="/admin" />}>
              {t("Buka halaman admin")}
            </Button>
          </div>
        </section>
      )}
    </main>
  );
}
