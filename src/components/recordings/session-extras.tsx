import { ChevronDown, Quote } from "lucide-react";
import type { Khusus } from "@/lib/pipeline/schemas";
import { getT } from "@/lib/i18n/server";
import { TimeButton } from "./player";

/**
 * Bagian khusus per jenis sesi (docs/PLAN.md bagian 23). Komponen server; cap waktu dan pemutar lewat `TimeButton`.
 */

type TimeOf = (sumber: number[]) => number | null;

function Time({ sumber, timeOf }: { sumber: number[]; timeOf: TimeOf }) {
  const ms = timeOf(sumber);
  return ms === null ? null : <TimeButton ms={ms} className="mt-0.5 h-fit shrink-0" />;
}

type SelfTest = Extract<Khusus, { jenis: "learning" }>["ujiDiri"];

/** Pembelajaran: pertanyaan uji diri ala catatan Cornell; jawaban tersembunyi sampai dibuka. */
export async function SelfTestList({ items, timeOf }: { items: SelfTest; timeOf: TimeOf }) {
  const t = await getT();
  return (
    <ol className="flex flex-col gap-2.5">
      {items.map((item, i) => (
        <li key={i}>
          <details className="group rounded-xl border border-border bg-card open:border-nila/40">
            <summary className="flex cursor-pointer list-none items-start gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
              <span
                aria-hidden="true"
                className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-nila-pekat"
              >
                {i + 1}
              </span>
              <span className="flex-1 font-semibold leading-snug text-nila-pekat">{item.pertanyaan}</span>
              <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-muted-foreground group-open:hidden">
                {t("Lihat jawaban")}
                <ChevronDown className="size-4" aria-hidden="true" />
              </span>
            </summary>
            <div className="flex gap-3 border-t border-border px-5 py-4 pl-14 leading-relaxed">
              <Time sumber={item.sumber} timeOf={timeOf} />
              <p>{item.jawaban}</p>
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
}

type Themes = Extract<Khusus, { jenis: "interview" }>;

/** Interview: tema dengan kutipan asli narasumber, lalu perbedaan pendapat bila ada. */
export async function ThemeList({
  khusus,
  timeOf,
  speakerOf,
}: {
  khusus: Themes;
  timeOf: TimeOf;
  /** Nama atau label pembicara dari segmen pertama yang dirujuk. */
  speakerOf: (sumber: number[]) => string | null;
}) {
  const t = await getT();
  return (
    <div className="flex flex-col gap-6">
      {khusus.tema.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {khusus.tema.map((theme, i) => (
            <article key={i} className="flex flex-col gap-3 rounded-xl border border-border bg-card px-5 py-4">
              <h3 className="text-lg font-bold leading-snug text-nila-pekat">{theme.judul}</h3>
              {theme.ringkas && <p className="leading-relaxed text-foreground/85">{theme.ringkas}</p>}
              <ul className="flex flex-col gap-3">
                {theme.kutipan.map((quote, j) => {
                  const speaker = speakerOf(quote.sumber);
                  return (
                    <li key={j} className="flex gap-3">
                      <Quote className="mt-1 size-4 shrink-0 text-kunyit" aria-hidden="true" />
                      <figure className="flex-1">
                        <blockquote className="leading-relaxed">“{quote.teks}”</blockquote>
                        <figcaption className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                          {speaker && <span className="font-semibold">{speaker}</span>}
                          <Time sumber={quote.sumber} timeOf={timeOf} />
                        </figcaption>
                      </figure>
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>
      )}
      {khusus.perbedaan.length > 0 && (
        <div className="rounded-xl border border-dashed border-kunyit/60 px-5 py-4">
          <h3 className="font-bold text-nila-pekat">{t("Perbedaan pendapat")}</h3>
          <ul className="mt-3 flex flex-col gap-3">
            {khusus.perbedaan.map((item, i) => (
              <li key={i} className="flex gap-3 leading-snug">
                <Time sumber={item.sumber} timeOf={timeOf} />
                <span>{item.teks}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

type Tasks = Extract<Khusus, { jenis: "meeting" }>["tugas"];

/** Rapat: tabel siapa mengerjakan apa dan tenggatnya, persis seperti di transkrip. */
export async function TaskTable({ items, timeOf }: { items: Tasks; timeOf: TimeOf }) {
  const t = await getT();
  const missing = (
    <span className="text-muted-foreground">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{t("Tidak disebut")}</span>
    </span>
  );
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[34rem] text-left text-[15px]">
        <thead className="border-b border-border text-sm text-muted-foreground">
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold">{t("Tugas")}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{t("Penanggung jawab")}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{t("Tenggat")}</th>
            <th scope="col" className="px-4 py-3 font-semibold">
              <span className="sr-only">{t("Menit rekaman")}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((task, i) => (
            <tr key={i} className="align-top">
              <td className="px-5 py-3 leading-snug">{task.apa}</td>
              <td className="px-4 py-3 font-semibold text-nila-pekat">{task.siapa || missing}</td>
              <td className="px-4 py-3">{task.tenggat || missing}</td>
              <td className="px-4 py-3 text-right">
                <Time sumber={task.sumber} timeOf={timeOf} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
