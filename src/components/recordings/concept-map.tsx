"use client";

import { useId, useMemo, useState } from "react";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import {
  conceptKey,
  edgePoint,
  layoutConcepts,
  NODE_HEIGHT,
  type ConceptGroup,
  type PlacedNode,
} from "@/lib/recordings/concept-layout";
import { cn } from "@/lib/utils";

type Peta = SummaryLayers["peta"];

const short = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function Group({
  group,
  selected,
  near,
  onSelect,
}: {
  group: ConceptGroup;
  selected: string | null;
  /** Konsep yang tersambung ke yang dipilih; sisanya diredupkan. */
  near: Set<string> | null;
  onSelect: (key: string) => void;
}) {
  const arrow = useId();
  const byKey = new Map(group.nodes.map((n) => [n.key, n]));
  const { x, y, w, h } = group.viewBox;
  return (
    <svg viewBox={`${x} ${y} ${w} ${h}`} className="h-auto w-full" style={{ maxHeight: 560 }} role="group" aria-label="Peta konsep">
      <defs>
        <marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--muted-foreground)" />
        </marker>
      </defs>
      {group.edges.map((e, i) => {
        const a = byKey.get(e.from)!;
        const b = byKey.get(e.to)!;
        const start = edgePoint(b, a);
        const end = edgePoint(a, b);
        const dim = near !== null && !(near.has(e.from) && near.has(e.to) && (e.from === selected || e.to === selected));
        return (
          <line
            key={i}
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
            stroke="var(--muted-foreground)"
            strokeWidth={e.cross ? 1 : 1.6}
            strokeDasharray={e.cross ? "4 4" : undefined}
            markerEnd={`url(#${arrow})`}
            opacity={dim ? 0.15 : 0.75}
          />
        );
      })}
      {group.edges.map((e, i) => {
        const a = byKey.get(e.from)!;
        const b = byKey.get(e.to)!;
        const start = edgePoint(b, a);
        const end = edgePoint(a, b);
        const label = short(e.label, 22);
        const width = label.length * 6.8 + 14;
        const dim = near !== null && !(near.has(e.from) && near.has(e.to) && (e.from === selected || e.to === selected));
        return (
          <g key={i} transform={`translate(${(start.x + end.x) / 2} ${(start.y + end.y) / 2})`} opacity={dim ? 0.2 : 1}>
            <rect x={-width / 2} y={-10} width={width} height={20} rx={10} fill="var(--background)" stroke="var(--border)" />
            <text textAnchor="middle" dy={4} fontSize={12} fontWeight={600} fill="var(--foreground)">
              {label}
            </text>
          </g>
        );
      })}
      {group.nodes.map((n: PlacedNode) => {
        const isRoot = n.level === 0;
        const isSelected = n.key === selected;
        const dim = near !== null && !near.has(n.key);
        return (
          <g
            key={n.key}
            transform={`translate(${n.x} ${n.y})`}
            role="button"
            tabIndex={0}
            aria-pressed={isSelected}
            aria-label={n.nama}
            opacity={dim ? 0.3 : 1}
            className="cursor-pointer focus:outline-none [&:focus-visible>rect]:stroke-kunyit [&:focus-visible>rect]:stroke-[3]"
            onClick={() => onSelect(n.key)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect(n.key);
              }
            }}
          >
            <rect
              x={-n.w / 2}
              y={-NODE_HEIGHT / 2}
              width={n.w}
              height={NODE_HEIGHT}
              rx={NODE_HEIGHT / 2}
              fill={isSelected ? "var(--kunyit)" : isRoot ? "var(--nila)" : "var(--card)"}
              stroke={isSelected ? "var(--nila-pekat)" : "var(--nila)"}
              strokeWidth={isRoot || isSelected ? 2 : 1.5}
            />
            <text
              textAnchor="middle"
              dy={5}
              fontSize={14}
              fontWeight={700}
              fill={isSelected ? "var(--nila-pekat)" : isRoot ? "#fff" : "var(--nila)"}
            >
              {n.shown}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Peta konsep. Konsep pusat ada di tengah, panah menunjukkan arah hubungan, dan menekan sebuah konsep
 * menyorot apa saja yang berhubungan dengannya. Di layar kecil peta digambar terlalu kecil, jadi daftar
 * kartu di bawahnya (konsep, artinya, dan kalimat hubungannya) menjadi cara membaca utama.
 */
export function ConceptMap({ peta }: { peta: Peta }) {
  const graph = useMemo(() => layoutConcepts(peta.konsep, peta.hubungan), [peta]);
  const [selected, setSelected] = useState<string | null>(null);
  if (peta.konsep.length === 0) return null;

  const names = new Map(peta.konsep.map((k) => [conceptKey(k.nama), k.nama.trim()]));
  const edges = graph.groups.flatMap((g) => g.edges);
  const near = selected
    ? new Set([selected, ...edges.filter((e) => e.from === selected || e.to === selected).flatMap((e) => [e.from, e.to])])
    : null;
  const ordered = [...peta.konsep].sort(
    (a, b) => (graph.degree.get(conceptKey(b.nama)) ?? 0) - (graph.degree.get(conceptKey(a.nama)) ?? 0),
  );
  const toggle = (key: string) => setSelected((current) => (current === key ? null : key));

  return (
    <figure className="flex flex-col gap-5">
      {graph.groups.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">
            <span className="hidden sm:inline">Tekan sebuah konsep untuk menyorot hubungannya. </span>
            Panah menunjukkan arah: &ldquo;A menuju B&rdquo; berarti panah dari A ke B.
          </p>
          <div className="hidden flex-col gap-4 sm:flex">
            {graph.groups.map((group, i) => (
              <div key={i} className="overflow-hidden rounded-xl border border-border bg-background/60 p-2">
                <Group group={group} selected={selected} near={near} onSelect={toggle} />
              </div>
            ))}
          </div>
        </>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {ordered.map((k) => {
          const key = conceptKey(k.nama);
          const mine = edges.filter((e) => e.from === key || e.to === key);
          const isSelected = key === selected;
          return (
            <article
              key={key}
              className={cn(
                "flex flex-col gap-2 rounded-xl border bg-card px-4 py-3",
                isSelected ? "border-nila ring-2 ring-kunyit" : "border-border",
              )}
            >
              <h3 className="font-bold text-nila-pekat">
                <button type="button" onClick={() => toggle(key)} aria-pressed={isSelected} className="text-left hover:underline">
                  {k.nama}
                </button>
              </h3>
              {k.definisi && <p className="text-sm leading-relaxed text-muted-foreground">{k.definisi}</p>}
              {mine.length > 0 && (
                <ul className="flex flex-col gap-1 text-sm leading-snug">
                  {mine.map((e, i) => {
                    const otherKey = e.from === key ? e.to : e.from;
                    const other = (
                      <button type="button" onClick={() => toggle(otherKey)} className="font-semibold text-nila hover:underline">
                        {names.get(otherKey)}
                      </button>
                    );
                    return (
                      <li key={i}>
                        {e.from === key ? (
                          <>
                            {k.nama} <span className="italic">{e.label}</span> {other}
                          </>
                        ) : (
                          <>
                            {other} <span className="italic">{e.label}</span> {k.nama}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </figure>
  );
}
