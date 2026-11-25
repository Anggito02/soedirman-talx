import Link from "next/link";
import { notFound } from "next/navigation";
import { LinkPending } from "@/components/nav/link-pending";
import { ShareLinksManager } from "@/components/recordings/share-links-manager";
import { requirePageUser } from "@/lib/auth/page";
import { brainIdsOfRecording, listBrains } from "@/lib/brains/queries";
import { getT } from "@/lib/i18n/server";
import { isUuid } from "@/lib/recordings/server";
import { shareOptionsFor } from "@/lib/share/options";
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
  const [recording, brainList, memberOf, links] = await Promise.all([
    getShareContext(databaseUrl, user.id, id),
    listBrains(databaseUrl, user.id),
    brainIdsOfRecording(databaseUrl, user.id, id),
    listShareLinks(databaseUrl, user.id, id),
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
        <Link
          href={`/rekaman/${id}`}
          className="tap inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-nila-pekat"
        >
          <LinkPending>{t("← Kembali ke rekaman")}</LinkPending>
        </Link>
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{t("Kelola Link")}</h1>
          <p className="mt-2 text-muted-foreground">{recording.title}</p>
        </div>
      </header>
      <ShareLinksManager recordingId={id} options={options} initial={links} />
    </main>
  );
}
