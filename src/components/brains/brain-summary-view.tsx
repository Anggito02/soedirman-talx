import Link from "next/link";
import type { ReactNode } from "react";
import { ConceptMap } from "@/components/recordings/concept-map";
import type { BrainGraph } from "@/lib/concepts/queries";
import type { BrainSummary } from "@/lib/pipeline/schemas";

const KIND_LABEL = { keputusan: "Keputusan", tugas: "Tugas", pertanyaan: "Pertanyaan yang masih terbuka" } as const;

/** Chip rekaman sumber sebuah butir; nomor rujukan (mulai 1) mengikuti urutan `recordings`. */
function Sources({ refs, recordings }: { refs: number[]; recordings: Array<{ id: string; title: string }> }) {
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {refs.map((n) => {
        const rec = recordings[n - 1];
        return rec ? (
          <Link
            key={n}
            href={`/rekaman/${rec.id}`}
            title={rec.title}
            className="rounded-md bg-accent px-1.5 py-0.5 text-xs font-bold text-accent-foreground hover:bg-kunyit hover:text-nila-pekat"
          >
            Rekaman {n}
          </Link>
        ) : null;
      })}
    </span>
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

/** Summary gabungan sebuah brain: inti, tema, poin kunci, peta, dan tindak lanjut, dengan rujukan ke rekamannya. */
export function BrainSummaryView({
  layers,
  recordings,
  graph,
}: {
  layers: BrainSummary;
  recordings: Array<{ id: string; title: string }>;
  /** Peta dari konsep gabungan (tahap 5); bila belum ada, peta buatan AI dipakai. */
  graph?: BrainGraph | null;
}) {
  const peta = graph?.peta ?? layers.peta;
  const kinds = (["keputusan", "tugas", "pertanyaan"] as const).filter((k) => layers.tindakLanjut.some((t) => t.jenis === k));
  return (
    <div className="flex flex-col gap-10">
      <Section id="inti-brain" title="Inti">
        <p className="max-w-3xl text-lg leading-relaxed text-nila-pekat">{layers.inti}</p>
      </Section>

      {layers.tema.length > 0 && (
        <Section id="tema-brain" title="Tema">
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

      {layers.poinKunci.length > 0 && (
        <Section id="poin-brain" title="Poin kunci">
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

      {peta.konsep.length > 0 && (
        <Section id="peta-brain" title="Peta pengetahuan">
          {graph && (
            <p className="-mt-2 text-sm text-muted-foreground">
              Konsep yang sama dari rekaman berbeda sudah disatukan.
              {graph.totalConcepts > graph.peta.konsep.length &&
                ` Menampilkan ${graph.peta.konsep.length} dari ${graph.totalConcepts} konsep yang paling sering disebut.`}
            </p>
          )}
          <ConceptMap peta={peta} />
        </Section>
      )}

      {kinds.length > 0 && (
        <Section id="tindak-brain" title="Tindak lanjut">
          <div className="flex flex-col gap-5">
            {kinds.map((kind) => (
              <div key={kind}>
                <h3 className="text-sm font-bold text-muted-foreground">{KIND_LABEL[kind]}</h3>
                <ul className="mt-2 flex flex-col gap-2">
                  {layers.tindakLanjut
                    .filter((t) => t.jenis === kind)
                    .map((t, i) => (
                      <li key={i} className="flex flex-col gap-1.5 sm:flex-row sm:gap-3">
                        <span className="leading-relaxed">{t.teks}</span>
                        <Sources refs={t.rekaman} recordings={recordings} />
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
