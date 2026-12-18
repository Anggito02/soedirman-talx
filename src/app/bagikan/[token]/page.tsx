import { env } from "cloudflare:workers";
import { Logo } from "@/components/brand/logo";
import { Summary } from "@/components/recordings/summary-view";
import { getT } from "@/lib/i18n/server";
import { formatDate, formatDateTime, formatDuration } from "@/lib/recordings/format";
import { OTHER_CLOUD } from "@/lib/recordings/recording-map";
import { SESSION_LABEL } from "@/lib/recordings/queries";
import { openShareLink } from "@/lib/share/store";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Summary dibagikan")} — Soedirman-Talx`, robots: { index: false, follow: false } };
}

/**
 * Halaman link berbagi publik (docs/PLAN.md bagian 27): tanpa login, hanya baca. Isinya salinan summary dan peta
 * pikiran saat link dibuat. Link yang kedaluwarsa, dicabut, atau tidak ada tampil sama. Header `noindex`,
 * `no-referrer`, dan `no-store` dipasang di proxy (`src/proxy.ts`).
 */
export default async function BagikanPage({ params }: { params: Promise<{ token: string }> }) {
  const t = await getT();
  const { token } = await params;
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL belum diisi");
  const opened = await openShareLink(databaseUrl, token);

  if (!opened) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-5 px-5 py-16 sm:px-8">
        <Logo />
        <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">{t("Link ini sudah tidak berlaku")}</h1>
        <p className="leading-relaxed text-muted-foreground">
          {t("Masa berlakunya sudah habis, link sudah dicabut, atau alamatnya tidak lengkap. Minta link baru ke orang yang membagikannya.")}</p>
      </main>
    );
  }

  const { snapshot, expiresAt, edits } = opened;
  const speakerOf = (sumber: number[]) => snapshot.quoteSpeakers[sumber.join(",")] ?? null;
  // Judul awan "Lain-lain" tersimpan dalam bahasa Indonesia di salinan; diterjemahkan untuk pembacanya.
  const map = snapshot.map
    ? { ...snapshot.map, clouds: snapshot.map.clouds.map((c) => (c.id === OTHER_CLOUD ? { ...c, judul: t("Lain-lain") } : c)) }
    : null;
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-5 py-8 sm:px-8 lg:py-12">
      <header className="flex flex-col gap-5">
        <Logo />
        <p className="w-fit rounded-lg border border-border bg-card px-3.5 py-2 text-sm text-muted-foreground">
          {t("Dibagikan untuk dibaca saja. Berlaku sampai {waktu}.", { waktu: formatDateTime(expiresAt, t) })}</p>
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{snapshot.title}</h1>
          <p className="mt-2 text-muted-foreground">
            {t(SESSION_LABEL[snapshot.sessionType])}, {formatDate(snapshot.recordedAt, t)}, {formatDuration(snapshot.durationMs, t)}.
            {snapshot.brainName && <> {t("Versi brain {nama}.", { nama: snapshot.brainName })}</>}
          </p>
        </div>
      </header>

      <Summary
        layers={snapshot.layers}
        title={snapshot.title}
        timeOf={() => null}
        speakerOf={speakerOf}
        map={map}
        // Suntingan peta selalu yang terbaru, tanpa nama penyunting (docs/PLAN.md bagian 35).
        mindMapEdit={edits.mindMap ? { doc: edits.mindMap.doc, by: null, at: edits.mindMap.at } : null}
        conceptEdit={edits.concept ? { doc: edits.concept.doc, by: null, at: edits.concept.at } : null}
      />

      <footer className="border-t border-border pt-6 text-sm text-muted-foreground">
        {edits.mindMap || edits.concept
          ? t("Summary ini salinan saat link dibagikan; mind map dan peta konsep yang disunting selalu menampilkan suntingan terbaru. Dibuat dengan Soedirman-Talx.")
          : t("Salinan ini dibuat saat link dibagikan dan tidak ikut berubah. Dibuat dengan Soedirman-Talx.")}</footer>
    </main>
  );
}
