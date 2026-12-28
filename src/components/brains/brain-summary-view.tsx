import Link from "next/link";
import type { ReactNode } from "react";
import { ConceptMap } from "@/components/recordings/concept-map";
import { KnowledgeMap } from "@/components/recordings/knowledge-map";
import { FollowUpHeading } from "@/components/recordings/follow-up-heading";
import { ContentTabs, type TabPanel } from "@/components/recordings/recording-tabs";
import type { BrainGraph } from "@/lib/concepts/queries";
import type { BrainSummary } from "@/lib/pipeline/schemas";
import { getT } from "@/lib/i18n/server";

/** Chip rekaman sumber sebuah butir, kecil dalam satu baris; nomor rujukan (mulai 1) mengikuti urutan `recordings`. */
async function Sources({ refs, recordings }: { refs: number[]; recordings: Array<{ id: string; title: string }> }) {
  const t = await getT();
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {refs.map((n) => {
        const rec = recordings[n - 1];
        return rec ? (
          <Link
            key={n}
            href={`/rekaman/${rec.id}`}
            title={rec.title}
            className="tap inline-flex items-center rounded-md bg-accent px-1.5 py-0.5 text-xs font-bold leading-none text-accent-foreground hover:bg-kunyit hover:text-kunyit-foreground"
          >
            {t("Rekaman {n}", { n })}
          </Link>
        ) : null;
      })}
    </span>
  );
}

/** Butir bersumber rekaman, dengan garis tepi berwarna supaya terbaca sebagai temuan lintas rekaman (bagian 43). */
function ItemList({
  items,
  recordings,
  tone = "kait",
}: {
  items: Array<{ teks: string; rekaman: number[] }>;
  recordings: Array<{ id: string; title: string }>;
  tone?: "kait" | "beda";
}) {
  return (
    <ul className="flex flex-col gap-4">
      {items.map((item, i) => (
        <li key={i} className={`flex flex-col gap-2 border-l-4 py-1 pl-4 ${tone === "beda" ? "border-kunyit" : "border-nila-pekat"}`}>
          <p className="max-w-3xl leading-relaxed">{item.teks}</p>
          <Sources refs={item.rekaman} recordings={recordings} />
        </li>
      ))}
    </ul>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-bold text-nila-pekat">
        {title}
      </h2>
      {children}
    </section>
  );
}

type BrainTab = "poin-kunci" | "ringkasan" | "kaitan" | "tindak-lanjut" | "peta";

/**
 * Summary gabungan sebuah brain (docs/PLAN.md bagian 44): Inti di atas, lalu lima tab, yaitu poin kunci bernomor,
 * ringkasan tema, keterkaitan dan perbedaan, tindak lanjut, dan peta. Tab yang isinya kosong tidak tampil.
 */
export async function BrainSummaryView({
  layers,
  recordings,
  graph,
  requestedTab,
}: {
  layers: BrainSummary;
  recordings: Array<{ id: string; title: string }>;
  /** Peta berawan dari konsep gabungan (tahap 5, bagian 33); bila belum ada, peta buatan AI dipakai. */
  graph?: BrainGraph | null;
  /** Tab di alamat (`?bagian=`). */
  requestedTab?: string;
}) {
  const t = await getT();
  const peta = layers.peta;
  const hasMap = Boolean(graph && graph.map.concepts.length > 0);
  const kinds = (["keputusan", "tugas", "pertanyaan"] as const).filter((k) => layers.tindakLanjut.some((item) => item.jenis === k));

  const candidates: Array<TabPanel<BrainTab> | null> = [
    layers.poinKunci.length > 0
      ? {
          id: "poin-kunci",
          content: (
            <ol className="flex flex-col divide-y divide-border">
              {layers.poinKunci.map((p, i) => (
                <li key={i} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3 py-4 first:pt-0 last:pb-0">
                  <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-nila-latar text-sm font-bold text-white">
                    {i + 1}
                  </span>
                  <div className="flex flex-col gap-2 pt-1">
                    <p className="max-w-3xl leading-relaxed">{p.teks}</p>
                    <Sources refs={p.rekaman} recordings={recordings} />
                  </div>
                </li>
              ))}
            </ol>
          ),
        }
      : null,
    layers.tema.length > 0
      ? {
          id: "ringkasan",
          content: (
            <ul className="grid gap-3 md:grid-cols-2">
              {layers.tema.map((tema, i) => (
                <li key={i} className="flex flex-col gap-2 rounded-xl border border-border bg-card px-5 py-4">
                  <h3 className="font-bold text-nila-pekat">{tema.judul}</h3>
                  <p className="leading-relaxed text-foreground/85">{tema.isi}</p>
                  <Sources refs={tema.rekaman} recordings={recordings} />
                </li>
              ))}
            </ul>
          ),
        }
      : null,
    layers.keterkaitan.length > 0 || layers.perbedaan.length > 0
      ? {
          id: "kaitan",
          content: (
            <>
              {layers.keterkaitan.length > 0 && (
                <Section id="kait-brain" title={t("Keterkaitan antartema")}>
                  <p className="-mt-2 text-sm text-muted-foreground">
                    {t("Hubungan yang baru terlihat bila beberapa rekaman dibaca bersama.")}
                  </p>
                  <ItemList items={layers.keterkaitan} recordings={recordings} />
                </Section>
              )}
              {layers.perbedaan.length > 0 && (
                <Section id="beda-brain" title={t("Perbedaan antarrekaman")}>
                  <p className="-mt-2 text-sm text-muted-foreground">
                    {t("Angka, tanggal, atau rencana yang disebut berbeda di rekaman yang berbeda. Periksa rekaman aslinya sebelum memutuskan.")}
                  </p>
                  <ItemList items={layers.perbedaan} recordings={recordings} tone="beda" />
                </Section>
              )}
            </>
          ),
        }
      : null,
    kinds.length > 0
      ? {
          id: "tindak-lanjut",
          content: (
            <div className="flex flex-col gap-4">
              {kinds.map((kind) => {
                const items = layers.tindakLanjut.filter((item) => item.jenis === kind);
                return (
                  <div key={kind} className="rounded-xl border border-border bg-card px-5 py-4">
                    <FollowUpHeading kind={kind} count={items.length} />
                    <ul className="mt-3 flex flex-col divide-y divide-border">
                      {items.map((item, i) => (
                        <li key={i} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                          <p className="leading-relaxed">{item.teks}</p>
                          <Sources refs={item.rekaman} recordings={recordings} />
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          ),
        }
      : null,
    hasMap || peta.konsep.length > 0
      ? {
          id: "peta",
          content:
            graph && hasMap ? (
              <div className="flex flex-col gap-4">
                <p className="text-sm text-muted-foreground">
                  {t("Konsep yang sama dari rekaman berbeda sudah disatukan dan dikelompokkan otomatis menurut keterkaitannya.")}
                  {graph.totalConcepts > graph.map.concepts.length &&
                    t(" Menampilkan {v0} dari {v1} konsep yang paling sering disebut.", { v0: graph.map.concepts.length, v1: graph.totalConcepts })}
                </p>
                <KnowledgeMap map={graph.map} kind="brain" />
              </div>
            ) : (
              <ConceptMap peta={peta} />
            ),
        }
      : null,
  ];
  const panels = candidates.filter((p): p is TabPanel<BrainTab> => p !== null);
  const initial = panels.find((p) => p.id === requestedTab)?.id ?? panels[0]?.id;
  const labels: Record<BrainTab, string> = {
    "poin-kunci": t("Poin Kunci"),
    ringkasan: t("Ringkasan"),
    kaitan: t("Keterkaitan & Perbedaan"),
    "tindak-lanjut": t("Tindak Lanjut"),
    peta: t("Peta Pengetahuan"),
  };
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="inti-brain" className="rounded-2xl bg-nila-latar px-6 py-6 text-white sm:px-8 sm:py-7">
        <h2 id="inti-brain" className="text-sm font-bold text-kunyit">
          {t("Inti")}
        </h2>
        <p className="mt-2 max-w-3xl text-lg leading-relaxed sm:text-xl">{layers.inti}</p>
      </section>
      {initial && <ContentTabs panels={panels} initial={initial} labels={labels} ariaLabel={t("Bagian rekap brain")} />}
    </div>
  );
}
