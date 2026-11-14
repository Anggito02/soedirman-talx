import type { SummaryLayers } from "@/lib/pipeline/schemas";

type Peta = SummaryLayers["peta"];

const W = 680;
const H = 420;
const FONT = 13;

const key = (name: string) => name.trim().toLowerCase();
const nodeWidth = (name: string) => Math.min(190, Math.max(70, name.length * 7.4 + 28));

/**
 * Peta konsep sederhana: konsep yang paling banyak terhubung di tengah, sisanya melingkar di sekitarnya,
 * dengan hubungan berlabel. Daftar konsep di bawah peta adalah versi teksnya.
 */
export function ConceptMap({ peta }: { peta: Peta }) {
  if (peta.konsep.length === 0) return null;
  const degree = new Map(peta.konsep.map((k) => [key(k.nama), 0]));
  for (const h of peta.hubungan) {
    degree.set(key(h.dari), (degree.get(key(h.dari)) ?? 0) + 1);
    degree.set(key(h.ke), (degree.get(key(h.ke)) ?? 0) + 1);
  }
  const ordered = [...peta.konsep].sort((a, b) => (degree.get(key(b.nama)) ?? 0) - (degree.get(key(a.nama)) ?? 0));
  const [center, ...ring] = ordered;
  const pos = new Map<string, { x: number; y: number }>();
  pos.set(key(center.nama), { x: W / 2, y: H / 2 });
  ring.forEach((k, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / ring.length;
    pos.set(key(k.nama), { x: W / 2 + Math.cos(angle) * (W / 2 - 110), y: H / 2 + Math.sin(angle) * (H / 2 - 40) });
  });

  return (
    <figure className="flex flex-col gap-5">
      <div className="overflow-hidden rounded-xl border border-border bg-background/60">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Peta konsep: ${peta.hubungan.map((h) => `${h.dari} ${h.label} ${h.ke}`).join("; ") || ordered.map((k) => k.nama).join(", ")}`}
          className="h-auto w-full"
        >
          <g stroke="var(--input)" strokeWidth={1.5}>
            {peta.hubungan.map((h, i) => {
              const a = pos.get(key(h.dari));
              const b = pos.get(key(h.ke));
              return a && b ? <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} /> : null;
            })}
          </g>
          {peta.hubungan.map((h, i) => {
            const a = pos.get(key(h.dari));
            const b = pos.get(key(h.ke));
            if (!a || !b) return null;
            const label = h.label.length > 26 ? `${h.label.slice(0, 25)}…` : h.label;
            const w = label.length * 6.2 + 12;
            return (
              <g key={i} transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2})`}>
                <rect x={-w / 2} y={-10} width={w} height={20} rx={10} fill="var(--card)" />
                <text textAnchor="middle" dy={4} fontSize={11} fontWeight={600} fill="var(--muted-foreground)">
                  {label}
                </text>
              </g>
            );
          })}
          {ordered.map((k, i) => {
            const p = pos.get(key(k.nama));
            if (!p) return null;
            const name = k.nama.length > 24 ? `${k.nama.slice(0, 23)}…` : k.nama;
            const w = nodeWidth(name);
            const isCenter = i === 0;
            return (
              <g key={k.nama} transform={`translate(${p.x} ${p.y})`}>
                <rect
                  x={-w / 2}
                  y={-17}
                  width={w}
                  height={34}
                  rx={17}
                  fill={isCenter ? "var(--nila)" : "var(--card)"}
                  stroke="var(--nila)"
                  strokeWidth={1.5}
                />
                <text textAnchor="middle" dy={4.5} fontSize={FONT} fontWeight={700} fill={isCenter ? "#fff" : "var(--nila)"}>
                  {name}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {ordered.map((k) => (
          <div key={k.nama}>
            <dt className="font-bold text-nila-pekat">{k.nama}</dt>
            <dd className="text-sm leading-relaxed text-muted-foreground">{k.definisi}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}
