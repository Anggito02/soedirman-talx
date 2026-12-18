import { Uploader } from "@/components/recordings/uploader";
import { requirePageUser } from "@/lib/auth/page";
import { listBrains, MAX_BRAINS_LISTED } from "@/lib/brains/queries";
import { brainChoices } from "@/lib/brains/labels";
import { getT } from "@/lib/i18n/server";


export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Upload")} — Soedirman-Talx` };
}

export default async function UnggahPage() {
  const t = await getT();
  const { user, databaseUrl } = await requirePageUser();
  const { items, truncated } = await listBrains(databaseUrl, user.id);
  const brains = brainChoices(items);
  return (
    <>
      <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:py-14">
        <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">{t("Upload rekaman")}</h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          {t("Dari perekam HP, alat perekam, Zoom, atau WhatsApp. Hasilnya sama dengan rekam langsung: transkrip, ringkasan, dan peta pengetahuan.")}</p>
        <div className="mt-8">
          <Uploader brains={brains} />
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
