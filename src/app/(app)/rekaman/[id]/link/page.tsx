import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/ui/skeleton";
import { BackNav } from "@/components/nav/back-nav";
import { ShareLinksManager } from "@/components/recordings/share-links-manager";
import { requirePageUser } from "@/lib/auth/page";
import { brainIdsOfRecording, listBrains } from "@/lib/brains/queries";
import { getT } from "@/lib/i18n/server";
import { isUuid } from "@/lib/recordings/server";
import { shareOptionsFor, type ShareOption } from "@/lib/share/options";
import { getShareContext, listShareLinks } from "@/lib/share/store";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Kelola Link")} — Soedirman-Talx` };
}

type Props = { params: Promise<{ id: string }> };

/**
 * Halaman Kelola Link (docs/PLAN.md bagian 31): link berbagi aktif satu rekaman. Hanya untuk yang boleh membagikan
 * rekaman ini, dengan syarat yang sama seperti tombol Bagikan di halaman rekaman.
 */
export default async function KelolaLinkPage({ params }: Props) {
  const t = await getT();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user, databaseUrl } = await requirePageUser();
  const [recording, { items: brainList }, memberOf] = await Promise.all([
    getShareContext(databaseUrl, user.id, id),
    // Brain yang memuat rekaman ini diurutkan lebih dulu, jadi tidak terpotong batas daftar.
    listBrains(databaseUrl, user.id, { recordingId: id }),
    brainIdsOfRecording(databaseUrl, user.id, id),
  ]);
  if (!recording?.done) notFound();
  const versionBrains = brainList.filter((b) => b.type !== "main" && memberOf.includes(b.id));
  const options = shareOptionsFor({
    owner: recording.mine,
    hasSummary: recording.hasSummary,
    baseLabel: t("Summary dasar"),
    versionBrains,
  });
  if (options.length === 0) notFound();

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-10 sm:px-8 lg:py-12">
      <header className="flex flex-col gap-4">
        <BackNav
          trail={[
            { label: t("Beranda"), href: "/beranda" },
            { label: recording.title, href: `/rekaman/${id}` },
            { label: t("Kelola Link") },
          ]}
          backLabel={t("Kembali ke rekaman")}
        />
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{t("Kelola Link")}</h1>
          <p className="mt-2 text-muted-foreground">{recording.title}</p>
        </div>
      </header>
      {/* Judul tampil lebih dulu; daftar link menyusul (docs/PLAN.md bagian 32). */}
      <Suspense fallback={<ListSkeleton rows={2} label={t("Memuat link…")} />}>
        <LinkList recordingId={id} options={options} me={{ id: user.id, databaseUrl }} />
      </Suspense>
    </main>
  );
}

async function LinkList({ recordingId, options, me }: { recordingId: string; options: ShareOption[]; me: { id: string; databaseUrl: string } }) {
  const links = await listShareLinks(me.databaseUrl, me.id, recordingId);
  return <ShareLinksManager recordingId={recordingId} options={options} initial={links} />;
}
