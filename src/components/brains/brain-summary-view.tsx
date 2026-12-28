import Link from "next/link";
import type { ReactNode } from "react";
import { ConceptMap } from "@/components/recordings/concept-map";
import { KnowledgeMap } from "@/components/recordings/knowledge-map";
import { FollowUpHeading } from "@/components/recordings/follow-up-heading";
import type { BrainGraph } from "@/lib/concepts/queries";
import type { BrainSummary } from "@/lib/pipeline/schemas";
import { getT } from "@/lib/i18n/server";


/** Chip rekaman sumber sebuah butir; nomor rujukan (mulai 1) mengikuti urutan `recordings`. */
async function Sources({ refs, recordings }: { refs: number[]; recordings: Array<{ id: string; title: string }> }) {
  const t = await getT();
  return (
    <span className="inline-flex shrink-0 flex-wrap gap-1.5">
      {refs.map((n) => {
        const rec = recordings[n - 1];
        return rec ? (
          <Link
            key={n}
            href={`/rekaman/${rec.id}`}
            title={rec.title}
            className="tap rounded-md bg-accent px-1.5 py-0.5 text-xs font-bold text-accent-foreground hover:bg-kunyit hover:text-kunyit-foreground"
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
    <ul className="flex flex-col gap-3">
      {items.map((item, i) => (
        <li
          key={i}
          className={`flex flex-col gap-1.5 border-l-4 py-1 pl-4 sm:flex-row sm:gap-3 ${tone === "beda" ? "border-kunyit" : "border-nila-pekat"}`}
        >
          <span className="leading-relaxed">{item.teks}</span>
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

/**
 * Summary gabungan sebuah brain: inti, tema, keterkaitan, perbedaan, poin kunci, peta, dan tindak lanjut, dengan
 * rujukan ke rekamannya.
 */
export async function BrainSummaryView({
  layers,
  recordings,
  graph,
}: {
  layers: BrainSummary;
  recordings: Array<{ id: string; title: string }>;
  /** Peta berawan dari konsep gabungan (tahap 5, bagian 33); bila belum ada, peta buatan AI dipakai. */
  graph?: BrainGraph | null;
}) {
  const t = await getT();
  const peta = layers.peta;
  const hasMap = Boolean(graph && graph.map.concepts.length > 0);
  const kinds = (["keputusan", "tugas", "pertanyaan"] as const).filter((k) => layers.tindakLanjut.some((t) => t.jenis === k));
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="inti-brain" className="rounded-2xl bg-nila-latar px-6 py-6 text-white sm:px-8 sm:py-7">
        <h2 id="inti-brain" className="text-sm font-bold text-kunyit">
          {t("Inti")}</h2>
        <p className="mt-2 max-w-3xl text-lg leading-relaxed sm:text-xl">{layers.inti}</p>
      </section>

      {layers.tema.length > 0 && (
        <Section id="tema-brain" title={t("Tema")}>
          <ul className="grid gap-3 md:grid-cols-2">
            {layers.tema.map((t, i) => (
              <li key={i} className="flex flex-col gap-2 rounded-xl border border-border bg-card px-5 py-4">
                <h3 className="font-bold text-nila-pekat">{t.judul}</h3>
                <p className="leading-relaxed text-foreground/85">{t.isi}</p>
                <Sources refs={t.rekaman} recordings={recordings} />
              </li>
            ))}
          </ul>
        </Section>
      )}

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

      {layers.poinKunci.length > 0 && (
        <Section id="poin-brain" title={t("Poin kunci")}>
          <ul className="flex flex-col gap-3">
            {layers.poinKunci.map((p, i) => (
              <li key={i} className="flex flex-col gap-1.5 sm:flex-row sm:gap-3">
                <span className="leading-relaxed">{p.teks}</span>
                <Sources refs={p.rekaman} recordings={recordings} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(hasMap || peta.konsep.length > 0) && (
        <Section id="peta-brain" title={t("Peta pengetahuan")}>
          {graph && hasMap ? (
            <>
              <p className="-mt-2 text-sm text-muted-foreground">
                {t("Konsep yang sama dari rekaman berbeda sudah disatukan dan dikelompokkan otomatis menurut keterkaitannya.")}{graph.totalConcepts > graph.map.concepts.length &&
                  t(" Menampilkan {v0} dari {v1} konsep yang paling sering disebut.", { v0: graph.map.concepts.length, v1: graph.totalConcepts })}
              </p>
              <KnowledgeMap map={graph.map} kind="brain" />
            </>
          ) : (
            <ConceptMap peta={peta} />
          )}
        </Section>
      )}

      {kinds.length > 0 && (
        <Section id="tindak-brain" title={t("Tindak lanjut")}>
          <div className="flex flex-col gap-4">
            {kinds.map((kind) => {
              const items = layers.tindakLanjut.filter((t) => t.jenis === kind);
              return (
                <div key={kind} className="rounded-xl border border-border bg-card px-5 py-4">
                  <FollowUpHeading kind={kind} count={items.length} />
                  <ul className="mt-3 flex flex-col divide-y divide-border">
                    {items.map((t, i) => (
                      <li key={i} className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                        <span className="leading-relaxed">{t.teks}</span>
                        <Sources refs={t.rekaman} recordings={recordings} />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Section>
      )}
    </div>
  );
}
