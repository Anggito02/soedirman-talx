import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Contoh hasil aplikasi: satu rekaman rapat, tiga poin ringkasan yang menunjuk ke menitnya,
 * dan peta konsepnya. Isinya contoh, tetapi bentuknya sama dengan yang akan dihasilkan aplikasi.
 */

const BARS = 64;
/** Posisi (dalam indeks batang) tiga poin ringkasan pada gelombang. */
const MARKS = [11, 31, 52];

/** Tinggi batang yang tetap sama di setiap render, menyerupai percakapan dengan jeda. */
function barHeight(i: number): number {
  const talk = Math.sin(i * 0.55) * 0.5 + Math.sin(i * 1.7 + 1) * 0.3 + Math.sin(i * 0.13) * 0.2;
  const pause = i % 17 === 9 || i % 23 === 4 ? 0.18 : 1;
  return Math.round((0.22 + Math.abs(talk) * 0.78) * pause * 100);
}

const points = [
  { time: "12:40", text: "Jalan dusun rusak sejak musim hujan dan menghambat angkutan panen." },
  { time: "34:05", text: "Warga sepakat memakai dana desa, ditambah gotong royong tiap Minggu." },
  { time: "58:22", text: "Tiap RT mendata warga yang bisa ikut sebelum akhir bulan." },
];

function Waveform() {
  return (
    <div className="relative">
      <div className="gelombang flex h-16 items-center gap-[3px]" aria-hidden="true">
        {Array.from({ length: BARS }, (_, i) => (
          <span
            key={i}
            style={{ height: `${barHeight(i)}%`, "--i": i } as CSSProperties}
            className={cn("w-full rounded-full", MARKS.includes(i) ? "bg-kunyit" : "bg-nila/75")}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] font-medium tabular-nums text-muted-foreground">
        <span>00:00</span>
        <span>1:12:08</span>
      </div>
    </div>
  );
}

function ConceptMap() {
  return (
    <svg
      viewBox="0 0 340 150"
      role="img"
      aria-label="Peta konsep: jalan dusun dibiayai dana desa, dikerjakan lewat gotong royong, yang butuh pendataan RT"
      className="h-auto w-full"
    >
      <g fill="none" stroke="var(--input)" strokeWidth="1.5">
        <path d="M92 40 L214 28" />
        <path d="M92 52 L196 104" />
        <path d="M262 122 L272 62" strokeDasharray="3 4" />
      </g>
      <g fontSize="10" fontWeight="600" fill="var(--muted-foreground)">
        <text x="150" y="25" textAnchor="middle">
          dibiayai
        </text>
        <text x="128" y="92" textAnchor="middle">
          dikerjakan lewat
        </text>
        <text x="300" y="96" textAnchor="middle">
          butuh
        </text>
      </g>
      <g fontSize="12" fontWeight="700">
        <rect x="4" y="28" width="90" height="34" rx="17" fill="var(--nila-latar)" />
        <text x="49" y="49" textAnchor="middle" fill="#fff">
          Jalan dusun
        </text>
        <rect x="214" y="10" width="84" height="32" rx="16" fill="var(--card)" stroke="var(--nila)" strokeWidth="1.5" />
        <text x="256" y="30" textAnchor="middle" fill="var(--nila)">
          Dana desa
        </text>
        <rect x="196" y="104" width="116" height="32" rx="16" fill="var(--card)" stroke="var(--nila)" strokeWidth="1.5" />
        <text x="254" y="124" textAnchor="middle" fill="var(--nila)">
          Gotong royong
        </text>
        <rect x="232" y="50" width="104" height="26" rx="13" fill="var(--accent)" />
        <text x="284" y="67" textAnchor="middle" fill="var(--accent-foreground)" fontSize="11">
          Pendataan RT
        </text>
      </g>
    </svg>
  );
}

export function Specimen({ className }: { className?: string }) {
  return (
    <figure
      className={cn(
        "overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_60px_-28px_rgba(30,42,94,0.35)]",
        className,
      )}
    >
      <div className="border-b border-border px-5 pt-5 pb-4 sm:px-6">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <p className="truncate text-sm font-bold text-nila-pekat">Musyawarah Dusun Krajan</p>
          <p className="shrink-0 text-xs font-medium text-muted-foreground">Rapat, 3 pembicara</p>
        </div>
        <Waveform />
      </div>

      <div>
        <div className="px-5 py-5 sm:px-6">
          <p className="text-xs font-semibold text-muted-foreground">Poin kunci</p>
          <ol className="mt-3 flex flex-col gap-3.5">
            {points.map((p) => (
              <li key={p.time} className="flex gap-3">
                <span className="mt-px h-fit shrink-0 rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-accent-foreground">
                  {p.time}
                </span>
                <span className="text-[13.5px] leading-snug text-foreground">{p.text}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="border-t border-border bg-background/60 px-5 py-5 sm:px-6">
          <p className="text-xs font-semibold text-muted-foreground">Peta pengetahuan</p>
          <div className="mt-3 max-w-[27rem]">
            <ConceptMap />
          </div>
        </div>
      </div>
      <figcaption className="sr-only">
        Contoh hasil: gelombang rekaman rapat dengan tiga penanda waktu, tiga poin kunci, dan peta konsepnya.
      </figcaption>
    </figure>
  );
}
