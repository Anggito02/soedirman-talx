"use client";

import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import {
  conceptKey,
  edgeLabel,
  edgePoint,
  LABEL_HEIGHT,
  layoutConcepts,
  NODE_HEIGHT,
  type ConceptGroup,
  type PlacedEdge,
  type PlacedNode,
} from "@/lib/recordings/concept-layout";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";


type Peta = SummaryLayers["peta"];
type Point = { x: number; y: number };

/** Ruang tambahan di sekitar peta supaya simpul bisa digeser keluar dari posisi awalnya. */
const DRAG_ROOM = 80;
/** Pergeseran minimal (piksel layar) sebelum tekan dianggap geser, bukan pilih. */
const DRAG_THRESHOLD = 4;
const KEY_STEP = 16;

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
  const t = useT();
  const arrow = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [moved, setMoved] = useState<ReadonlyMap<string, Point>>(() => new Map());
  const drag = useRef<{ key: string; pointer: number; start: Point; origin: Point; active: boolean } | null>(null);

  const box = {
    x: group.viewBox.x - DRAG_ROOM,
    y: group.viewBox.y - DRAG_ROOM / 2,
    w: group.viewBox.w + DRAG_ROOM * 2,
    h: group.viewBox.h + DRAG_ROOM,
  };
  const nodes = group.nodes.map((n) => ({ ...n, ...moved.get(n.key) }));
  const byKey = new Map(nodes.map((n) => [n.key, n]));

  const clamp = (n: PlacedNode, p: Point): Point => ({
    x: Math.min(box.x + box.w - n.w / 2 - 4, Math.max(box.x + n.w / 2 + 4, p.x)),
    y: Math.min(box.y + box.h - NODE_HEIGHT / 2 - 4, Math.max(box.y + NODE_HEIGHT / 2 + 4, p.y)),
  });
  const moveTo = (n: PlacedNode, p: Point) => setMoved((current) => new Map(current).set(n.key, clamp(n, p)));

  function onPointerDown(event: PointerEvent<SVGGElement>, n: PlacedNode) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { key: n.key, pointer: event.pointerId, start: { x: event.clientX, y: event.clientY }, origin: { x: n.x, y: n.y }, active: false };
  }

  function onPointerMove(event: PointerEvent<SVGGElement>, n: PlacedNode) {
    const d = drag.current;
    const rect = svg.current?.getBoundingClientRect();
    if (!d || d.pointer !== event.pointerId || d.key !== n.key || !rect) return;
    const dx = event.clientX - d.start.x;
    const dy = event.clientY - d.start.y;
    if (!d.active && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    d.active = true;
    const scale = box.w / rect.width;
    moveTo(n, { x: d.origin.x + dx * scale, y: d.origin.y + dy * scale });
  }

  function onPointerUp(event: PointerEvent<SVGGElement>, n: PlacedNode) {
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return;
    drag.current = null;
    if (!d.active) onSelect(n.key);
  }

  function onKeyDown(event: KeyboardEvent<SVGGElement>, n: PlacedNode) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(n.key);
      return;
    }
    const step = event.shiftKey ? KEY_STEP * 3 : KEY_STEP;
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const d = delta[event.key];
    if (!d) return;
    event.preventDefault();
    moveTo(n, { x: n.x + d.x, y: n.y + d.y });
  }

  const dimEdge = (e: PlacedEdge) => near !== null && !(near.has(e.from) && near.has(e.to) && (e.from === selected || e.to === selected));

  return (
    <div className="relative">
      {moved.size > 0 && (
        <button
          type="button"
          onClick={() => setMoved(new Map())}
          className="absolute top-1 right-1 z-10 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-nila hover:bg-secondary sm:min-h-0 sm:px-2.5 sm:py-1.5"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {t("Kembalikan susunan")}</button>
      )}
      <svg
        ref={svg}
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        className="mx-auto block h-auto w-full select-none"
        style={{ maxWidth: box.w, maxHeight: 620 }}
        role="group"
        aria-label={t("Peta konsep. Geser konsep untuk mengatur ulang; dengan papan ketik, pakai tombol panah.")}
      >
        <defs>
          <marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="var(--nila)" />
          </marker>
        </defs>
        {group.edges.map((e, i) => {
          const a = byKey.get(e.from)!;
          const b = byKey.get(e.to)!;
          const start = edgePoint(b, a);
          const end = edgePoint(a, b);
          return (
            <line
              key={`l${i}`}
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke="var(--nila)"
              strokeWidth={e.cross ? 1.2 : 1.6}
              strokeDasharray={e.cross ? "5 4" : undefined}
              markerEnd={`url(#${arrow})`}
              opacity={dimEdge(e) ? 0.12 : 0.55}
            />
          );
        })}
        {group.edges.map((e, i) => {
          const a = byKey.get(e.from)!;
          const b = byKey.get(e.to)!;
          const { text, w } = edgeLabel(e.label);
          return (
            <g
              key={`t${i}`}
              transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2})`}
              opacity={dimEdge(e) ? 0.2 : 1}
              pointerEvents="none"
            >
              <rect x={-w / 2} y={-LABEL_HEIGHT / 2} width={w} height={LABEL_HEIGHT} rx={6} fill="var(--accent)" />
              <text textAnchor="middle" dy={4} fontSize={12} fontWeight={600} fill="var(--accent-foreground)">
                {text}
              </text>
            </g>
          );
        })}
        {nodes.map((n) => {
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
              style={{ touchAction: "none" }}
              className="cursor-grab focus:outline-none active:cursor-grabbing [&:focus-visible>rect]:stroke-kunyit [&:focus-visible>rect]:stroke-[3]"
              onPointerDown={(event) => onPointerDown(event, n)}
              onPointerMove={(event) => onPointerMove(event, n)}
              onPointerUp={(event) => onPointerUp(event, n)}
              onPointerCancel={() => (drag.current = null)}
              onKeyDown={(event) => onKeyDown(event, n)}
            >
              <title>{n.nama}</title>
              <rect
                x={-n.w / 2}
                y={-NODE_HEIGHT / 2}
                width={n.w}
                height={NODE_HEIGHT}
                rx={NODE_HEIGHT / 2}
                fill={isSelected ? "var(--kunyit)" : isRoot ? "var(--nila-latar)" : "var(--card)"}
                stroke={isSelected ? "var(--kunyit-foreground)" : "var(--nila)"}
                strokeWidth={isRoot || isSelected ? 2 : 1.5}
              />
              <text
                textAnchor="middle"
                dy={5}
                fontSize={14}
                fontWeight={700}
                fill={isSelected ? "var(--kunyit-foreground)" : isRoot ? "#fff" : "var(--nila)"}
              >
                {n.shown}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Peta konsep. Konsep pusat ada di tengah, panah menunjukkan arah hubungan, menekan sebuah konsep menyorot
 * hubungannya, dan konsep bisa digeser untuk mengatur ulang susunan. Di layar kecil peta terlalu kecil, jadi daftar
 * kartu di bawahnya (konsep, artinya, dan hubungannya) menjadi cara membaca utama.
 */
export function ConceptMap({ peta }: { peta: Peta }) {
  const t = useT();
  const graph = useMemo(() => layoutConcepts(peta.konsep, peta.hubungan), [peta]);
  const [picked, setSelected] = useState<string | null>(null);
  const cards = useRef(new Map<string, HTMLElement>());
  const { names, edges, linked, loose } = useMemo(() => {
    const edges = graph.groups.flatMap((g) => g.edges);
    const seen = new Set<string>();
    const unique = peta.konsep.filter((k) => {
      const key = conceptKey(k.nama);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const degree = (nama: string) => graph.degree.get(conceptKey(nama)) ?? 0;
    return {
      names: new Map(unique.map((k) => [conceptKey(k.nama), k.nama.trim()])),
      edges,
      linked: unique.filter((k) => degree(k.nama) > 0).sort((a, b) => degree(b.nama) - degree(a.nama)),
      loose: unique.filter((k) => degree(k.nama) === 0),
    };
  }, [graph, peta.konsep]);
  if (peta.konsep.length === 0) return null;

  // Pilihan lama yang konsepnya sudah tidak ada (summary disusun ulang) diabaikan.
  const selected = picked !== null && names.has(picked) ? picked : null;
  const near = selected
    ? new Set([selected, ...edges.filter((e) => e.from === selected || e.to === selected).flatMap((e) => [e.from, e.to])])
    : null;
  const toggle = (key: string) => setSelected((current) => (current === key ? null : key));
  /** Dari daftar: pilih konsep lain lalu bawa kartunya ke layar. */
  const jump = (key: string) => {
    setSelected(key);
    const card = cards.current.get(key);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "nearest" });
    card?.focus({ preventScroll: true });
  };

  return (
    <figure className="flex flex-col gap-6">
      {graph.groups.length > 0 && (
        <div className="hidden flex-col gap-3 sm:flex">
          <p className="text-sm text-muted-foreground">
            {t("Tekan konsep untuk menyorot hubungannya, atau geser untuk mengatur susunan. Panah menunjukkan arah: “A menuju B” berarti panah dari A ke B.")}</p>
          {graph.groups.map((group) => (
            // Kunci dari isi kelompok: bila peta berubah, susunan hasil geser ikut diatur ulang.
            <div key={group.nodes.map((n) => n.key).sort().join("|")} className="rounded-2xl border border-border bg-card p-3">
              <Group group={group} selected={selected} near={near} onSelect={toggle} />
            </div>
          ))}
        </div>
      )}

      {linked.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-base font-bold text-nila-pekat">
            {t("Daftar konsep")}{" "}<span className="font-semibold text-muted-foreground">({linked.length + loose.length})</span>
          </h3>
          <div className="columns-1 gap-3 md:columns-2">
            {linked.map((k) => {
              const key = conceptKey(k.nama);
              const mine = edges.filter((e) => e.from === key || e.to === key);
              const isSelected = key === selected;
              return (
                <article
                  key={key}
                  ref={(el) => {
                    if (el) cards.current.set(key, el);
                    else cards.current.delete(key);
                  }}
                  tabIndex={-1}
                  className={cn(
                    "mb-3 flex break-inside-avoid flex-col gap-3 rounded-xl border bg-card px-4 py-3.5 outline-none transition-colors",
                    isSelected ? "border-nila bg-accent/40 ring-2 ring-kunyit" : "border-border",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h4 className="font-bold leading-snug text-nila-pekat">
                      <button type="button" onClick={() => toggle(key)} aria-pressed={isSelected} className="tap text-left hover:text-nila">
                        {k.nama}
                      </button>
                    </h4>
                    <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">
                      {t("{n} hubungan", { n: mine.length })}</span>
                  </div>
                  {k.definisi && <p className="text-sm leading-relaxed text-foreground/80">{k.definisi}</p>}
                  <ul className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
                    {mine.map((e, i) => {
                      const outgoing = e.from === key;
                      const otherKey = outgoing ? e.to : e.from;
                      const otherName = names.get(otherKey);
                      const other = (
                        <button
                          type="button"
                          onClick={() => jump(otherKey)}
                          className="tap rounded font-semibold text-nila underline-offset-2 hover:underline"
                        >
                          {otherName}
                        </button>
                      );
                      const label = <span className="text-muted-foreground">{e.label}</span>;
                      const Icon = outgoing ? ArrowRight : ArrowLeft;
                      return (
                        <li key={i} className="flex items-start gap-2 leading-snug">
                          <Icon className="mt-0.5 size-3.5 shrink-0 text-kunyit" aria-hidden="true" />
                          <span className="flex flex-wrap gap-x-1.5">
                            {/* Nama konsep kartu ini hanya untuk pembaca layar; arah terlihat dari ikon. */}
                            {outgoing ? (
                              <>
                                <span className="sr-only">{k.nama}</span> {label} {other}
                              </>
                            ) : (
                              <>
                                {other} {label} <span className="sr-only">{k.nama}</span>
                              </>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </article>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            <ArrowRight className="inline size-3 text-kunyit" aria-hidden="true" /> {t("hubungan dari konsep itu,")}{" "}
            <ArrowLeft className="inline size-3 text-kunyit" aria-hidden="true" /> {t("hubungan menuju konsep itu.")}</p>
        </div>
      )}

      {loose.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-base font-bold text-nila-pekat">{linked.length > 0 ? t("Konsep lain") : t("Daftar konsep")}</h3>
          <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-border bg-card px-4 py-3.5 md:grid-cols-2">
            {loose.map((k) => (
              <div key={conceptKey(k.nama)}>
                <dt className="font-bold text-nila-pekat">{k.nama}</dt>
                {k.definisi && <dd className="text-sm leading-relaxed text-foreground/80">{k.definisi}</dd>}
              </div>
            ))}
          </dl>
        </div>
      )}
    </figure>
  );
}
