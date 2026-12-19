import Link from "next/link";
import { getT } from "@/lib/i18n/server";

/** Pilihan versi summary yang dibaca: summary dasar (`id` null), atau versi sebuah brain. */
export async function VersionNav({
  recordingId,
  versions,
  selected,
}: {
  recordingId: string;
  versions: Array<{ id: string | null; name: string }>;
  selected: string | null;
}) {
  const t = await getT();
  return (
    <nav aria-label={t("Versi summary")} className="-mb-4 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">{t("Versi summary:")}</span>
      {versions.map((v) => {
        const active = selected === v.id;
        return (
          <Link
            key={v.id ?? "main"}
            href={v.id ? `/rekaman/${recordingId}?brain=${v.id}` : `/rekaman/${recordingId}`}
            aria-current={active ? "page" : undefined}
            scroll={false}
            className={
              active
                ? "rounded-full bg-nila-latar px-3 py-1 font-semibold text-white"
                : "rounded-full border border-border px-3 py-1 font-semibold text-nila-pekat hover:bg-secondary"
            }
          >
            {v.name}
          </Link>
        );
      })}
    </nav>
  );
}
