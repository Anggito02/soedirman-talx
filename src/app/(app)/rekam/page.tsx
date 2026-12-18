import { Recorder } from "@/components/recordings/recorder";
import { requirePageUser } from "@/lib/auth/page";
import { listBrains, MAX_BRAINS_LISTED } from "@/lib/brains/queries";
import { brainChoices } from "@/lib/brains/labels";
import { getT } from "@/lib/i18n/server";


export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Rekam")} — Soedirman-Talx` };
}

export default async function RekamPage() {
  const t = await getT();
  const { user, databaseUrl } = await requirePageUser();
  const { items, truncated } = await listBrains(databaseUrl, user.id);
  const brains = brainChoices(items);
  return (
    <>
      <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:py-14">
        <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">{t("Rekam sesi")}</h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          {t("Rekaman disimpan per 5 menit dan langsung di-upload, jadi sesi panjang tetap aman walau koneksi sempat putus. Di iPhone, layar harus tetap menyala selama merekam.")}</p>
        <div className="mt-8">
          <Recorder brains={brains} />
          {truncated && (
            <p className="mt-3 text-sm text-muted-foreground">
              {t("Hanya {n} brain terbaru yang tampil di pilihan ini. Brain lain tetap ada di Beranda.", { n: MAX_BRAINS_LISTED })}
            </p>
          )}
        </div>
      </main>
    </>
  );
}
