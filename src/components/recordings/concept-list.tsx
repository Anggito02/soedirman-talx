import { ArrowLeft, ArrowRight } from "lucide-react";
import { getT } from "@/lib/i18n/server";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { OTHER_CLOUD, type RecordingMap } from "@/lib/recordings/recording-map";
import { cloudColor } from "@/lib/recordings/cloud-color";
import { TimeButton } from "./player";

interface Item {
  key: string;
  nama: string;
  definisi: string;
  ms: number | null;
  out: { label: string; to: string }[];
  in: { label: string; from: string }[];
}

/**
 * Tab Daftar Konsep di halaman rekaman (docs/PLAN.md bagian 40): konsep per kelompok topik, dengan definisi dan
 * hubungannya. Tanpa peta berawan (rekaman lama), memakai peta ringkas di summary.
 */
export async function ConceptList({
  map,
  peta,
  timeOf,
}: {
  map: RecordingMap | null;
  peta: SummaryLayers["peta"];
  timeOf: (sumber: number[]) => number | null;
}) {
  const t = await getT();
  const groups = map ? fromMap(map, timeOf) : fromPeta(peta);
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  return (
    <section aria-labelledby="daftar-konsep" className="flex flex-col gap-5">
      <h2 id="daftar-konsep" className="text-xl font-bold text-nila-pekat">
        {t("Daftar konsep")} <span className="font-semibold text-muted-foreground">({total})</span>
      </h2>
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-3">
          {groups.length > 1 && (
            <h3 className="flex items-center gap-2 font-bold text-nila-pekat">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: group.color }} />
              {group.judul}
            </h3>
          )}
          <div className="columns-1 gap-3 md:columns-2">
            {group.items.map((item) => (
              <article key={item.key} className="mb-3 flex break-inside-avoid flex-col gap-2 rounded-xl border border-border bg-card px-4 py-3.5">
                <h4 className="flex items-start gap-2 font-bold text-nila-pekat">
                  {item.ms !== null && <TimeButton ms={item.ms} className="mt-0.5 h-fit shrink-0" />}
                  <span>{item.nama}</span>
                </h4>
                {item.definisi && <p className="text-sm leading-relaxed text-foreground/80">{item.definisi}</p>}
                {(item.out.length > 0 || item.in.length > 0) && (
                  <ul className="flex flex-col gap-1 text-sm text-foreground/80">
                    {item.out.map((r, i) => (
                      <li key={`o${i}`} className="flex gap-1.5">
                        <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-kunyit" aria-label={t("hubungan dari konsep itu,")} />
                        <span>
                          {r.label} <strong className="font-semibold text-nila-pekat">{r.to}</strong>
                        </span>
                      </li>
                    ))}
                    {item.in.map((r, i) => (
                      <li key={`i${i}`} className="flex gap-1.5">
                        <ArrowLeft className="mt-0.5 size-3.5 shrink-0 text-kunyit" aria-label={t("hubungan menuju konsep itu.")} />
                        <span>
                          <strong className="font-semibold text-nila-pekat">{r.from}</strong> {r.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>
        </div>
      ))}
      {total > 0 && (
        <p className="text-xs text-muted-foreground">
          <ArrowRight className="inline size-3 text-kunyit" aria-hidden="true" /> {t("hubungan dari konsep itu,")}{" "}
          <ArrowLeft className="inline size-3 text-kunyit" aria-hidden="true" /> {t("hubungan menuju konsep itu.")}
        </p>
      )}
    </section>
  );
}

function fromMap(map: RecordingMap, timeOf: (sumber: number[]) => number | null) {
  const nameOf = new Map(map.concepts.map((c) => [c.key, c.nama]));
  return map.clouds
    .map((cloud, ci) => ({
      id: cloud.id,
      judul: cloud.judul,
      color: cloudColor(cloud.id === OTHER_CLOUD ? -1 : ci),
      items: map.concepts
        .filter((c) => c.cloud === cloud.id)
        .sort((a, b) => b.rank - a.rank)
        .map(
          (c): Item => ({
            key: c.key,
            nama: c.nama,
            definisi: c.definisi,
            ms: timeOf(c.sumber),
            out: map.relations.filter((r) => r.from === c.key).map((r) => ({ label: r.label, to: nameOf.get(r.to) ?? r.to })),
            in: map.relations.filter((r) => r.to === c.key).map((r) => ({ label: r.label, from: nameOf.get(r.from) ?? r.from })),
          }),
        ),
    }))
    .filter((g) => g.items.length > 0);
}

function fromPeta(peta: SummaryLayers["peta"]) {
  const items = peta.konsep.map(
    (k): Item => ({
      key: k.nama,
      nama: k.nama,
      definisi: k.definisi,
      ms: null,
      out: peta.hubungan.filter((h) => h.dari === k.nama).map((h) => ({ label: h.label, to: h.ke })),
      in: peta.hubungan.filter((h) => h.ke === k.nama).map((h) => ({ label: h.label, from: h.dari })),
    }),
  );
  return items.length > 0 ? [{ id: "semua", judul: "", color: "transparent", items }] : [];
}
