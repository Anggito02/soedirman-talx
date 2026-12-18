"use client";

import { ArrowLeft, ArrowRight, Expand, Minus, Plus, Scan, X } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { edgeLabel, LABEL_HEIGHT, NODE_HEIGHT } from "@/lib/recordings/concept-layout";
import { cloudNodeKey, initialOpenClouds, layoutRecordingMap, type MapEdge, type MapLayout, type MapNode } from "@/lib/recordings/cloud-layout";
import { OTHER_CLOUD, type MapRelation, type RecordingMap } from "@/lib/recordings/recording-map";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { MapDownload } from "./map-download";

/**
 * Peta konsep berawan sebuah rekaman (docs/PLAN.md bagian 33). Konsep dikelompokkan per topik dalam awan yang bisa
 * dibuka-tutup; awan berisi konsep pusat terbuka lebih dulu. Latar bisa digeser dan diperbesar; di HP lewat tampilan
 * layar penuh (geser satu jari, cubit dua jari), supaya menggulir halaman tetap normal. Daftar kartu konsep per awan
 * ada di bawahnya.
 */

type View = { k: number; x: number; y: number };
const START: View = { k: 1, x: 0, y: 0 };
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 4;
const CLOUD_NODE_H = NODE_HEIGHT + 8;

/** Warna awan; dipakai tipis sebagai latar dan tegas sebagai garis tepi, jadi terbaca di mode terang dan gelap. */
/** Warna awan: token `--peta-1` sampai `--peta-8` di `globals.css`, dengan nilai sendiri di mode gelap (bagian 34). */
const CLOUD_COLOR_COUNT = 8;
const cloudColor = (index: number) => (index < 0 ? "var(--muted-foreground)" : `var(--peta-${(index % CLOUD_COLOR_COUNT) + 1})`);

const heightOf = (n: MapNode) => (n.kind === "cloud" ? CLOUD_NODE_H : NODE_HEIGHT);

/** Titik di tepi kotak simpul tujuan, supaya ujung panah tidak tertutup simpul. */
function edgePoint(from: MapNode, to: MapNode): { x: number; y: number } {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if (dx === 0 && dy === 0) return { x: to.x, y: to.y };
  const tx = dx === 0 ? Infinity : (to.w / 2 + 3) / Math.abs(dx);
  const ty = dy === 0 ? Infinity : (heightOf(to) / 2 + 3) / Math.abs(dy);
  const t = Math.min(tx, ty);
  return { x: to.x + dx * t, y: to.y + dy * t };
}

const strokeOf = (e: MapEdge) => 1.2 + Math.min(4, e.weight - 1) * 0.7;

function MapCanvas({
  layout,
  selected,
  near,
  onSelect,
  onToggleCloud,
  full,
  view,
  setView,
}: {
  layout: MapLayout;
  selected: string | null;
  near: Set<string> | null;
  onSelect: (key: string) => void;
  onToggleCloud: (id: string) => void;
  /** Layar penuh: sentuhan juga menggeser dan memperbesar. */
  full: boolean;
  view: View;
  setView: (update: (v: View) => View) => void;
}) {
  const t = useT();
  const arrow = useId();
  const svg = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ start: { x: number; y: number }; origin: View; dist: number; mid: { x: number; y: number } } | null>(null);
  const box = layout.viewBox;

  /** Koordinat layar menjadi koordinat peta (sebelum geser dan perbesar). */
  const toMap = (clientX: number, clientY: number) => {
    const el = svg.current;
    const m = el?.getScreenCTM();
    if (!el || !m) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  // Gulir roda: di layar penuh selalu memperbesar; di halaman hanya dengan Ctrl/⌘, supaya halaman tetap bisa digulir.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!full && !event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const p = toMap(event.clientX, event.clientY);
      const factor = Math.exp(-event.deltaY * 0.0015);
      setView((v) => zoomAt(v, p, factor));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  function onPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.pointerType === "touch" && !full) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Penunjuk sudah tidak aktif (mis. dilepas sangat cepat); geser tetap jalan selama kursor di atas peta.
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    startGesture();
  }

  function startGesture() {
    const pts = [...pointers.current.values()];
    if (pts.length === 0) {
      gesture.current = null;
      return;
    }
    const mid = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    gesture.current = { start: toMap(mid.x, mid.y), origin: view, dist, mid };
  }

  function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    const mid = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
    const here = toMap(mid.x, mid.y);
    let next: View = { ...g.origin, x: g.origin.x + here.x - g.start.x, y: g.origin.y + here.y - g.start.y };
    if (pts.length > 1 && g.dist > 0) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      next = zoomAt(next, here, dist / g.dist);
    }
    setView(() => next);
  }

  function onPointerEnd(event: ReactPointerEvent<SVGSVGElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    startGesture();
  }

  return (
    <svg
      ref={svg}
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      preserveAspectRatio="xMidYMid meet"
      className={cn("block h-full w-full select-none", full ? "cursor-grab" : "sm:cursor-grab")}
      style={{ touchAction: full ? "none" : "pan-y" }}
      role="group"
      aria-label={t("Peta konsep berawan. Tekan awan untuk membuka atau menutupnya, tekan konsep untuk menyorot hubungannya.")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <defs>
        <marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--nila)" />
        </marker>
      </defs>
      <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
        <MapContent layout={layout} selected={selected} near={near} onSelect={onSelect} onToggleCloud={onToggleCloud} arrow={arrow} />
      </g>
    </svg>
  );
}

/**
 * Isi peta (awan, garis, label, simpul). Ber-memo: saat peta digeser atau diperbesar, hanya atribut `transform` di
 * induknya yang berubah, jadi isi ini tidak digambar ulang setiap frame (docs/PLAN.md bagian 33, perbaikan
 * release-gate).
 */
const MapContent = memo(function MapContent({
  layout,
  selected,
  near,
  onSelect,
  onToggleCloud,
  arrow,
}: {
  layout: MapLayout;
  selected: string | null;
  near: Set<string> | null;
  onSelect: (key: string) => void;
  onToggleCloud: (id: string) => void;
  arrow: string;
}) {
  const t = useT();
  const byKey = new Map(layout.nodes.map((n) => [n.key, n]));
  const cloudById = new Map(layout.clouds.map((c) => [c.id, c]));
  const dimEdge = (e: MapEdge) => near !== null && !(near.has(e.from) && near.has(e.to) && (e.from === selected || e.to === selected));
  const nodeHandlers = (n: MapNode) => ({
    // Tekan simpul tidak memulai geser latar.
    onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
    onClick: () => (n.kind === "cloud" ? onToggleCloud(n.cloud) : onSelect(n.key)),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      if (n.kind === "cloud") onToggleCloud(n.cloud);
      else onSelect(n.key);
    },
  });
  return (
    <>
        {layout.clouds
          .filter((c) => c.open)
          .map((c) => (
            <g key={c.id}>
              <rect x={c.x} y={c.y} width={c.w} height={c.h} rx={22} fill={cloudColor(c.color)} fillOpacity={0.07} stroke={cloudColor(c.color)} strokeOpacity={0.55} strokeWidth={1.5} />
              <g
                role="button"
                tabIndex={0}
                aria-expanded="true"
                aria-label={t("Tutup awan {judul}", { judul: c.judul })}
                className="cursor-pointer focus:outline-none [&:focus-visible>rect]:stroke-kunyit [&:focus-visible>rect]:stroke-[3]"
                {...nodeHandlers({ key: cloudNodeKey(c.id), kind: "cloud", nama: c.judul, shown: c.judul, cloud: c.id, x: 0, y: 0, w: 0, center: false, bridge: false })}
              >
                <rect x={c.x + 10} y={c.y + 8} width={Math.min(c.w - 20, c.judul.length * 7.4 + 70)} height={26} rx={13} fill="transparent" stroke="transparent" />
                <text x={c.x + 22} y={c.y + 26} fontSize={13} fontWeight={700} fill="var(--nila-pekat)">
                  ▾ {c.judul.length > 40 ? `${c.judul.slice(0, 39)}…` : c.judul}
                  <tspan fill="var(--muted-foreground)" fontWeight={600}>{` · ${t("{n} konsep", { n: c.count })}`}</tspan>
                </text>
              </g>
            </g>
          ))}
        {layout.edges.map((e, i) => {
          const a = byKey.get(e.from);
          const b = byKey.get(e.to);
          if (!a || !b) return null;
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
              strokeWidth={strokeOf(e)}
              strokeDasharray={e.weak ? "6 5" : undefined}
              markerEnd={e.label ? `url(#${arrow})` : undefined}
              opacity={dimEdge(e) ? 0.1 : e.cross ? 0.4 : 0.6}
            />
          );
        })}
        {layout.edges.map((e, i) => {
          const a = byKey.get(e.from);
          const b = byKey.get(e.to);
          if (!a || !b || (!e.label && e.count < 2)) return null;
          const { text, w } = e.label ? edgeLabel(e.label) : { text: String(e.count), w: 26 };
          return (
            <g key={`t${i}`} transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2})`} opacity={dimEdge(e) ? 0.2 : 1} pointerEvents="none">
              <rect x={-w / 2} y={-LABEL_HEIGHT / 2} width={w} height={LABEL_HEIGHT} rx={6} fill="var(--accent)" />
              <text textAnchor="middle" dy={4} fontSize={12} fontWeight={600} fill="var(--accent-foreground)" fontStyle={e.weak ? "italic" : undefined}>
                {text}
              </text>
            </g>
          );
        })}
        {layout.nodes.map((n) => {
          const isSelected = n.key === selected;
          const dim = near !== null && !near.has(n.key);
          const h = heightOf(n);
          const box = cloudById.get(n.cloud);
          const cloudCount = n.kind === "cloud" ? box?.count ?? 0 : 0;
          const color = cloudColor(box?.color ?? -1);
          return (
            <g
              key={n.key}
              transform={`translate(${n.x} ${n.y})`}
              role="button"
              tabIndex={0}
              aria-pressed={n.kind === "concept" ? isSelected : undefined}
              aria-expanded={n.kind === "cloud" ? false : undefined}
              aria-label={n.kind === "cloud" ? t("Buka awan {judul}, {n} konsep", { judul: n.nama, n: cloudCount }) : n.nama}
              opacity={dim ? 0.3 : 1}
              className="cursor-pointer focus:outline-none [&:focus-visible>rect]:stroke-kunyit [&:focus-visible>rect]:stroke-[3]"
              {...nodeHandlers(n)}
            >
              <title>{n.bridge ? `${n.nama} — ${t("konsep penghubung antarkelompok")}` : n.nama}</title>
              {n.bridge && !isSelected && (
                <rect x={-n.w / 2 - 5} y={-h / 2 - 5} width={n.w + 10} height={h + 10} rx={(h + 10) / 2} fill="none" stroke="var(--kunyit)" strokeWidth={2.5} strokeDasharray="3 3" />
              )}
              <rect
                x={-n.w / 2}
                y={-h / 2}
                width={n.w}
                height={h}
                rx={h / 2}
                fill={isSelected ? "var(--kunyit)" : n.center ? "var(--nila-latar)" : n.kind === "cloud" ? "var(--secondary)" : "var(--card)"}
                stroke={isSelected ? "var(--kunyit-foreground)" : n.center ? "var(--nila)" : color}
                strokeWidth={n.center || isSelected ? 2 : 1.5}
                strokeDasharray={n.kind === "cloud" ? "4 3" : undefined}
              />
              <text
                textAnchor="middle"
                dy={n.kind === "cloud" ? -1 : 5}
                fontSize={n.kind === "cloud" ? 13 : 14}
                fontWeight={700}
                fill={isSelected ? "var(--kunyit-foreground)" : n.center ? "#fff" : "var(--nila)"}
              >
                {n.kind === "cloud" ? `▸ ${n.shown}` : n.shown}
              </text>
              {n.kind === "cloud" && (
                <text textAnchor="middle" dy={14} fontSize={11} fontWeight={600} fill="var(--muted-foreground)">
                  {t("{n} konsep", { n: cloudCount })}
                </text>
              )}
            </g>
          );
        })}
    </>
  );
});

/** Tidak pernah berubah: dipakai untuk tahu apakah komponen sudah berjalan di browser (bukan render server). */
const subscribeNever = () => () => {};

const SMALL_QUERY = "(max-width: 639px)";
const subscribeSmall = (onChange: () => void) => {
  const query = window.matchMedia(SMALL_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isSmallScreen = () => window.matchMedia(SMALL_QUERY).matches;

/** Tampilan yang memperbesar awan pertama (awan pusat) sampai memenuhi bingkai peta. */
function focusView(layout: MapLayout): View {
  const cloud = layout.clouds[0];
  const box = layout.viewBox;
  if (!cloud) return START;
  const k = Math.min(2.6, Math.max(1, Math.min(box.w / cloud.w, box.h / cloud.h) * 0.92));
  const cx = cloud.x + cloud.w / 2;
  const cy = cloud.y + cloud.h / 2;
  return { k, x: box.x + box.w / 2 - cx * k, y: box.y + box.h / 2 - cy * k };
}

function zoomAt(v: View, p: { x: number; y: number }, factor: number): View {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k * factor));
  const r = k / v.k;
  return { k, x: p.x - (p.x - v.x) * r, y: p.y - (p.y - v.y) * r };
}

function Toolbar({
  full,
  onFull,
  setView,
  center,
  hideWeak,
  onHideWeak,
  hasWeak,
  allOpen,
  onAll,
}: {
  full: boolean;
  onFull: () => void;
  setView: (update: (v: View) => View) => void;
  center: { x: number; y: number };
  hideWeak: boolean;
  onHideWeak: () => void;
  hasWeak: boolean;
  allOpen: boolean;
  onAll: () => void;
}) {
  const t = useT();
  const btn = "tap inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold text-nila hover:bg-secondary";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={btn} onClick={() => setView((v) => zoomAt(v, center, 1.25))} aria-label={t("Perbesar peta")}>
        <Plus className="size-4" aria-hidden="true" />
      </button>
      <button type="button" className={btn} onClick={() => setView((v) => zoomAt(v, center, 0.8))} aria-label={t("Perkecil peta")}>
        <Minus className="size-4" aria-hidden="true" />
      </button>
      <button type="button" className={btn} onClick={() => setView(() => START)}>
        <Scan className="size-4" aria-hidden="true" />
        {t("Pas layar")}</button>
      <button type="button" className={btn} onClick={onAll}>
        {allOpen ? t("Tutup semua awan") : t("Buka semua awan")}</button>
      {hasWeak && (
        <button type="button" className={btn} onClick={onHideWeak} aria-pressed={hideWeak}>
          {hideWeak ? t("Tampilkan hubungan lemah") : t("Sembunyikan hubungan lemah")}</button>
      )}
      <button type="button" className={cn(btn, "ml-auto")} onClick={onFull}>
        {full ? <X className="size-4" aria-hidden="true" /> : <Expand className="size-4" aria-hidden="true" />}
        {full ? t("Tutup layar penuh") : t("Layar penuh")}</button>
    </div>
  );
}

/**
 * Daftar kartu konsep per awan. Ber-memo, jadi tidak ikut digambar ulang saat peta digeser. Lompatan dari kartu ke
 * konsep lain menggulir dan memfokuskan kartu tujuan setelah awannya terbuka (bukan pada render yang sama).
 */
const ConceptCards = memo(function ConceptCards({
  map,
  relationsOf,
  open,
  selected,
  onToggleCloud,
  onSelect,
  onJump,
  jump,
}: {
  map: RecordingMap;
  relationsOf: ReadonlyMap<string, MapRelation[]>;
  open: ReadonlySet<string>;
  selected: string | null;
  onToggleCloud: (id: string) => void;
  onSelect: (key: string) => void;
  onJump: (key: string) => void;
  /** Lompatan terakhir dari kartu; `n` berubah setiap kali, supaya lompatan ke konsep yang sama tetap jalan. */
  jump: { key: string; n: number } | null;
}) {
  const t = useT();
  const cards = useRef(new Map<string, HTMLElement>());
  const nameOf = useMemo(() => new Map(map.concepts.map((c) => [c.key, c.nama])), [map]);
  const select = onSelect;
  const toggleCloud = onToggleCloud;
  const jumpTo = onJump;

  useEffect(() => {
    if (!jump) return;
    const card = cards.current.get(jump.key);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "nearest" });
    card?.focus({ preventScroll: true });
  }, [jump]);

  return (
    <>
        {map.clouds.map((cloud, ci) => {
          const members = map.concepts.filter((c) => c.cloud === cloud.id).sort((a, b) => b.rank - a.rank);
          return (
            <details key={cloud.id} open={open.has(cloud.id)} className="group rounded-xl border border-border bg-card">
              <summary
                className="tap flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-bold text-nila-pekat [&::-webkit-details-marker]:hidden"
                onClick={(event) => {
                  event.preventDefault();
                  toggleCloud(cloud.id);
                }}
              >
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: cloudColor(cloud.id === OTHER_CLOUD ? -1 : ci) }} />
                  {cloud.judul}
                </span>
                <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">
                  {t("{n} konsep", { n: members.length })}</span>
              </summary>
              <div className="columns-1 gap-3 px-3 pb-3 md:columns-2">
                {members.map((c) => {
                  const mine = relationsOf.get(c.key) ?? [];
                  const isSelected = c.key === selected;
                  return (
                    <article
                      key={c.key}
                      ref={(el) => {
                        if (el) cards.current.set(c.key, el);
                        else cards.current.delete(c.key);
                      }}
                      tabIndex={-1}
                      className={cn(
                        "mb-3 flex break-inside-avoid flex-col gap-3 rounded-xl border bg-background px-4 py-3.5 outline-none transition-colors",
                        isSelected ? "border-nila ring-2 ring-kunyit" : "border-border",
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h4 className="font-bold leading-snug text-nila-pekat">
                          <button type="button" onClick={() => select(c.key)} aria-pressed={isSelected} className="tap text-left hover:text-nila">
                            {c.nama}
                          </button>
                        </h4>
                        <span className="flex shrink-0 flex-wrap justify-end gap-1">
                          {c.bridge && (
                            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">{t("Penghubung")}</span>
                          )}
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">
                            {t("{n} hubungan", { n: mine.length })}</span>
                        </span>
                      </div>
                      {c.definisi && <p className="text-sm leading-relaxed text-foreground/80">{c.definisi}</p>}
                      {mine.length > 0 && (
                        <ul className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
                          {mine.map((r, i) => {
                            const outgoing = r.from === c.key;
                            const other = outgoing ? r.to : r.from;
                            const Icon = outgoing ? ArrowRight : ArrowLeft;
                            const otherButton = (
                              <button type="button" onClick={() => jumpTo(other)} className="tap rounded font-semibold text-nila underline-offset-2 hover:underline">
                                {nameOf.get(other)}
                              </button>
                            );
                            const label = <span className="text-muted-foreground">{r.label}</span>;
                            return (
                              <li key={i} className="flex items-start gap-2 leading-snug">
                                <Icon className="mt-0.5 size-3.5 shrink-0 text-kunyit" aria-hidden="true" />
                                <span className="flex flex-wrap gap-x-1.5">
                                  {outgoing ? (
                                    <>
                                      <span className="sr-only">{c.nama}</span> {label} {otherButton}
                                    </>
                                  ) : (
                                    <>
                                      {otherButton} {label} <span className="sr-only">{c.nama}</span>
                                    </>
                                  )}
                                  {r.weak && <span className="text-xs italic text-muted-foreground">({t("lemah")})</span>}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </div>
            </details>
          );
        })}
    </>
  );
});

/**
 * `kind`: `recording` untuk peta rekaman (garis putus-putus = hubungan lemah), `brain` untuk peta brain (garis tebal =
 * disebut di lebih banyak rekaman, bingkai kuning = konsep penghubung antarkelompok).
 */
export function KnowledgeMap({
  map,
  kind = "recording",
  note,
  action,
}: {
  map: RecordingMap;
  kind?: "recording" | "brain";
  /** Keterangan "Disunting …" (docs/PLAN.md bagian 35). */
  note?: ReactNode;
  /** Tombol "Sunting"; tampil satu kelompok dengan PNG dan PDF, sama seperti di mind map. */
  action?: ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => initialOpenClouds(map));
  const [picked, setPicked] = useState<string | null>(null);
  const [hideWeak, setHideWeak] = useState(false);
  const [full, setFull] = useState(false);
  const [view, setViewState] = useState<View>(START);
  const [jump, setJump] = useState<{ key: string; n: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const figureId = useId();

  const shown = useMemo(() => (hideWeak ? { ...map, relations: map.relations.filter((r) => !r.weak) } : map), [map, hideWeak]);
  // Tata letak dihitung di browser saja, bukan di server saat render pertama: biayanya tumbuh dengan ukuran peta, dan
  // batas CPU Worker paket gratis 10 ms (docs/PLAN.md bagian 33, perbaikan release-gate).
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  const layout = useMemo(() => (mounted ? layoutRecordingMap(shown, open) : null), [mounted, shown, open]);
  const setView = useCallback((update: (v: View) => View) => setViewState(update), []);

  // Layar sempit: peta utuh terlalu kecil untuk dibaca, jadi tampilan awal langsung fokus ke awan pusat. Disesuaikan
  // saat render (bukan di effect), sekali saja; "Pas layar" tetap menampilkan seluruh peta.
  const small = useSyncExternalStore(subscribeSmall, isSmallScreen, () => false);
  const [focused, setFocused] = useState(false);
  // Peta lain (mis. "Perbarui mind map", ganti versi brain, atau suntingan tersimpan): pilihan, awan terbuka, dan posisi
  // pandang disetel ulang. Dibandingkan lewat bentuknya, bukan identitas objek, supaya muat ulang data yang sama tidak
  // mengganggu.
  const shape = useMemo(() => `${map.center ?? ""}#${map.concepts.map((c) => `${c.key}@${c.cloud}`).join("|")}`, [map]);
  const [shapeSeen, setShapeSeen] = useState(shape);
  if (shape !== shapeSeen) {
    setShapeSeen(shape);
    setOpen(initialOpenClouds(map));
    setPicked(null);
    setJump(null);
    setViewState(START);
    setFocused(false);
  }
  if (small && !focused && layout) {
    setFocused(true);
    setViewState(focusView(layout));
  }

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (full && !el.open) el.showModal();
    if (!full && el.open) el.close();
  }, [full]);

  const keys = useMemo(() => new Set(map.concepts.map((c) => c.key)), [map]);
  const cloudOf = useMemo(() => new Map(map.concepts.map((c) => [c.key, c.cloud])), [map]);
  /** Hubungan tiap konsep, dikelompokkan sekali (bukan disaring ulang untuk setiap kartu). */
  const relationsOf = useMemo(() => {
    const result = new Map<string, MapRelation[]>();
    for (const r of shown.relations) {
      for (const key of r.from === r.to ? [r.from] : [r.from, r.to]) {
        const list = result.get(key);
        if (list) list.push(r);
        else result.set(key, [r]);
      }
    }
    return result;
  }, [shown]);
  const selected = picked !== null && keys.has(picked) ? picked : null;
  const near = useMemo(
    () => (selected ? new Set([selected, ...(relationsOf.get(selected) ?? []).flatMap((r) => [r.from, r.to])]) : null),
    [selected, relationsOf],
  );
  const toggleCloud = useCallback(
    (id: string) =>
      setOpen((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );
  const select = useCallback((key: string) => setPicked((current) => (current === key ? null : key)), []);
  /** Dari kartu: pilih konsep lain, buka awannya, lalu (setelah awan terbuka) bawa kartunya ke layar. */
  const jumpTo = useCallback(
    (key: string) => {
      setPicked(key);
      const cloud = cloudOf.get(key);
      if (cloud) setOpen((current) => (current.has(cloud) ? current : new Set([...current, cloud])));
      setJump((current) => ({ key, n: (current?.n ?? 0) + 1 }));
    },
    [cloudOf],
  );

  if (map.concepts.length === 0) return null;
  const allOpen = map.clouds.every((c) => open.has(c.id));
  const box = layout?.viewBox ?? { x: 0, y: 0, w: 0, h: 0 };
  const toolbar = (
    <Toolbar
      full={full}
      onFull={() => setFull((f) => !f)}
      setView={setView}
      center={{ x: box.x + box.w / 2, y: box.y + box.h / 2 }}
      hideWeak={hideWeak}
      onHideWeak={() => setHideWeak((h) => !h)}
      hasWeak={map.relations.some((r) => r.weak)}
      allOpen={allOpen}
      onAll={() => setOpen(allOpen ? new Set() : new Set(map.clouds.map((c) => c.id)))}
    />
  );
  const canvas = (isFull: boolean) =>
    layout ? (
      <MapCanvas layout={layout} selected={selected} near={near} onSelect={select} onToggleCloud={toggleCloud} full={isFull} view={view} setView={setView} />
    ) : (
      <p role="status" className="flex h-full items-center justify-center text-sm text-muted-foreground">
        {t("Menyusun peta…")}
      </p>
    );

  return (
    <figure id={figureId} className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="-mb-1 flex flex-wrap items-center justify-between gap-2">
          {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {action}
            <MapDownload source={{ kind: "svg", containerId: figureId }} filename={kind === "brain" ? "peta-brain" : "peta-konsep"} />
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          <span className="hidden sm:inline">{t("Seret latar untuk menggeser, Ctrl + gulir untuk memperbesar.")} </span>
          <span className="sm:hidden">{t("Ketuk Layar penuh untuk menggeser dan mencubit peta.")} </span>
          {kind === "brain"
            ? t("Warna menandai kelompok konsep yang saling terkait. Garis tebal: hubungan yang disebut di lebih banyak rekaman. Bingkai kuning putus-putus: konsep penghubung antarkelompok.")
            : t("Garis tebal: hubungan yang sering disebut. Garis putus-putus: hubungan yang belum tampak disebut di bagian transkrip sumbernya.")}</p>
        {toolbar}
        <div className="h-[min(65vh,620px)] min-h-72 overflow-hidden rounded-2xl border border-border bg-card">{!full && canvas(false)}</div>
      </div>

      <dialog
        ref={dialog}
        onClose={() => setFull(false)}
        aria-label={t("Peta konsep layar penuh")}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-0 backdrop:bg-black/40"
      >
        {full && (
          <div className="flex h-full flex-col gap-3 p-3 sm:p-4">
            {toolbar}
            <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border bg-card">{canvas(true)}</div>
          </div>
        )}
      </dialog>

      <div className="flex flex-col gap-3">
        <h3 className="text-base font-bold text-nila-pekat">
          {t("Daftar konsep")}{" "}<span className="font-semibold text-muted-foreground">({map.concepts.length})</span>
        </h3>
        <ConceptCards map={map} relationsOf={relationsOf} open={open} selected={selected} onToggleCloud={toggleCloud} onSelect={select} onJump={jumpTo} jump={jump} />
        <p className="text-xs text-muted-foreground">
          <ArrowRight className="inline size-3 text-kunyit" aria-hidden="true" /> {t("hubungan dari konsep itu,")}{" "}
          <ArrowLeft className="inline size-3 text-kunyit" aria-hidden="true" /> {t("hubungan menuju konsep itu.")}</p>
      </div>
    </figure>
  );
}
