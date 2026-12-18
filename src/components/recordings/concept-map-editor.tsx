"use client";

import { ArrowLeftRight, LocateFixed, Plus, Trash2 } from "lucide-react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import {
  addCloud,
  addConcept,
  addRelation,
  clearPositions,
  docToRecordingMap,
  moveConcept,
  removeCloud,
  removeConcept,
  removeRelation,
  renameCloud,
  reverseRelation,
  updateConcept,
  updateRelation,
} from "@/lib/maps/concept-doc";
import { conceptDocSchema, MAX_CLOUDS, MAX_CONCEPTS, MAX_RELATIONS, parseMapDoc, type ConceptDoc } from "@/lib/maps/edit-doc";
import type { Translate } from "@/lib/i18n/locales";
import { layoutRecordingMap, type MapLayout } from "@/lib/recordings/cloud-layout";
import { NODE_HEIGHT } from "@/lib/recordings/concept-layout";
import type { RecordingMap } from "@/lib/recordings/recording-map";
import { cn } from "@/lib/utils";
import type { AiProof } from "@/lib/maps/ai-seal";
import { EditorFrame, MapEditLauncher, useMapEditSession } from "./map-edit-session";

/**
 * Penyunting peta konsep (docs/PLAN.md bagian 35, potongan 3):
 * - Daftar (HP dan laptop): awan, konsep (nama, definisi, awan), dan hubungan (dari, label, ke, arah);
 * - Kanvas (laptop): peta berawan dengan simpul yang bisa digeser; posisinya tersimpan relatif terhadap awannya.
 * Kunci, simpan otomatis, urungkan, dan riwayat lewat `map-edit-session.tsx`.
 */

interface Props {
  recordingId: string;
  brainId: string;
  aiDoc: ConceptDoc;
  /** Peta AI, untuk sumber, rank, dan bobot konsep asal AI di kanvas. */
  aiMap: RecordingMap;
  sourceHash: string;
  /** Segel server untuk `sourceHash` (docs/PLAN.md bagian 38); `null` bila server belum punya kuncinya. */
  aiSeal: string | null;
  canTakeOver: boolean;
}

export function ConceptMapEditor({ recordingId, brainId, aiDoc, aiMap, sourceHash, aiSeal, canTakeOver }: Props) {
  const t = useT();
  return (
    <MapEditLauncher
      recordingId={recordingId}
      brainId={brainId}
      kind="concept"
      aiDoc={aiDoc}
      sourceHash={sourceHash}
      canTakeOver={canTakeOver}
      title={t("Sunting peta konsep")}
      parseDoc={parseConcepts}
    >
      {({ initial, onClosed }) => (
        <EditorBody
          recordingId={recordingId}
          brainId={brainId}
          aiDoc={aiDoc}
          aiProof={aiSeal ? { sidik: sourceHash, segel: aiSeal } : null}
          aiMap={aiMap}
          initial={initial}
          onClosed={onClosed}
        />
      )}
    </MapEditLauncher>
  );
}

/** Alasan peta konsep belum bisa disimpan: nama kosong, atau melewati batas dokumen (sama dengan pemeriksaan server). */
function conceptProblem(doc: ConceptDoc, t: Translate): string | null {
  if (doc.clouds.some((c) => !c.judul.trim()) || doc.concepts.some((c) => !c.nama.trim())) {
    return t("Ada konsep atau awan tanpa nama. Isi dulu supaya bisa disimpan.");
  }
  if (doc.concepts.length > MAX_CONCEPTS || doc.relations.length > MAX_RELATIONS || doc.clouds.length > MAX_CLOUDS) {
    return t("Peta konsep paling banyak {k} konsep, {h} hubungan, dan {a} awan.", { k: MAX_CONCEPTS, h: MAX_RELATIONS, a: MAX_CLOUDS });
  }
  return parseMapDoc("concept", doc).ok ? null : t("Isi peta tidak sah.");
}

const parseConcepts = (value: unknown): ConceptDoc | null => conceptDocSchema.safeParse(value).data ?? null;

const subscribeWide = (onChange: () => void) => {
  const query = window.matchMedia("(min-width: 768px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isWide = () => window.matchMedia("(min-width: 768px)").matches;

function EditorBody({
  recordingId,
  brainId,
  aiDoc,
  aiProof,
  aiMap,
  initial,
  onClosed,
}: {
  recordingId: string;
  brainId: string;
  aiDoc: ConceptDoc;
  aiProof: AiProof | null;
  aiMap: RecordingMap;
  initial: { doc: ConceptDoc; version: number };
  onClosed: () => void;
}) {
  const t = useT();
  const session = useMapEditSession({
    recordingId,
    brainId,
    kind: "concept",
    initial,
    onClosed,
    blocker: (doc: ConceptDoc) => conceptProblem(doc, t),
    parseDoc: parseConcepts,
    aiDoc,
    aiProof,
  });
  const wide = useSyncExternalStore(subscribeWide, isWide, () => false);
  const [chosen, setChosen] = useState<"kanvas" | "daftar" | null>(null);
  const view = chosen ?? (wide ? "kanvas" : "daftar");
  const [selected, setSelected] = useState<string | null>(null);

  const tools = wide ? (
    <div role="group" aria-label={t("Tampilan penyunting")} className="flex rounded-lg border border-border p-0.5">
      {(["kanvas", "daftar"] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => setChosen(v)}
          className={cn("rounded-md px-2.5 py-1 text-sm font-semibold", view === v ? "bg-secondary text-nila-pekat" : "text-muted-foreground")}
        >
          {v === "kanvas" ? t("Kanvas") : t("Daftar")}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <EditorFrame
      title={t("Sunting peta konsep")}
      session={session}
      aiDoc={aiDoc}
      revertQuestion={t("Kembalikan peta konsep ke versi AI? Suntinganmu bisa dipulihkan lagi lewat Urungkan atau Riwayat.")}
      tools={tools}
    >
      {view === "kanvas" ? (
        <CanvasView doc={session.doc} aiMap={aiMap} apply={session.apply} update={session.update} selected={selected} onSelect={setSelected} />
      ) : (
        <ListView doc={session.doc} apply={session.apply} update={session.update} />
      )}
    </EditorFrame>
  );
}

const field = "rounded-lg border border-input bg-card px-2 text-sm";

type Update = (change: (current: ConceptDoc) => ConceptDoc, merge?: string) => void;

function ConceptFields({ doc, conceptKey, apply, update }: { doc: ConceptDoc; conceptKey: string; apply: (d: ConceptDoc) => void; update: Update }) {
  const t = useT();
  const concept = doc.concepts.find((c) => c.key === conceptKey);
  if (!concept) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <input
          aria-label={t("Nama konsep")}
          className={cn(field, "h-10 min-w-0 flex-1 font-semibold")}
          value={concept.nama}
          maxLength={200}
          onChange={(e) => {
            const nama = e.target.value;
            update((current) => updateConcept(current, concept.key, { nama }), `nama:${concept.key}`);
          }}
        />
        <select
          aria-label={t("Awan")}
          className={cn(field, "h-10 max-w-40")}
          value={concept.cloud}
          onChange={(e) => apply(moveConcept(doc, concept.key, e.target.value))}
        >
          {doc.clouds.map((c) => (
            <option key={c.id} value={c.id}>
              {c.judul}
            </option>
          ))}
        </select>
        <Button
          variant="ghost"
          size="icon"
          className="tap shrink-0 text-destructive"
          aria-label={t("Hapus konsep {nama}", { nama: concept.nama })}
          onClick={() => apply(removeConcept(doc, concept.key))}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
      <textarea
        aria-label={t("Definisi {nama}", { nama: concept.nama })}
        placeholder={t("Definisi singkat (boleh kosong)")}
        className={cn(field, "min-h-14 py-1.5")}
        value={concept.definisi}
        maxLength={1000}
        onChange={(e) => {
          const definisi = e.target.value;
          update((current) => updateConcept(current, concept.key, { definisi }), `definisi:${concept.key}`);
        }}
      />
    </div>
  );
}

function ListView({ doc, apply, update }: { doc: ConceptDoc; apply: (d: ConceptDoc) => void; update: Update }) {
  const t = useT();
  const nameOf = new Map(doc.concepts.map((c) => [c.key, c.nama]));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        {doc.clouds.map((cloud) => {
          const members = doc.concepts.filter((c) => c.cloud === cloud.id);
          return (
            <section key={cloud.id} aria-label={cloud.judul} className="rounded-xl border border-border bg-card px-4 py-3">
              <div className="flex items-center gap-2">
                <input
                  aria-label={t("Judul awan")}
                  className={cn(field, "h-10 min-w-0 flex-1 font-bold text-nila-pekat")}
                  value={cloud.judul}
                  maxLength={200}
                  onChange={(e) => {
                    const judul = e.target.value;
                    update((current) => renameCloud(current, cloud.id, judul), `judul:${cloud.id}`);
                  }}
                />
                {members.length === 0 && (
                  <Button variant="ghost" size="icon" className="tap text-destructive" aria-label={t("Hapus awan kosong")} onClick={() => apply(removeCloud(doc, cloud.id))}>
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </div>
              <ul className="mt-3 flex flex-col gap-4">
                {members.map((c) => (
                  <li key={c.key}>
                    <ConceptFields doc={doc} conceptKey={c.key} apply={apply} update={update} />
                  </li>
                ))}
              </ul>
              <Button variant="outline" size="sm" className="tap mt-3 gap-1.5" onClick={() => apply(addConcept(doc, cloud.id, t("Konsep baru")).doc)}>
                <Plus aria-hidden="true" className="size-4" />
                {t("Tambah konsep")}
              </Button>
            </section>
          );
        })}
        <Button variant="outline" className="tap w-fit gap-1.5" onClick={() => apply(addCloud(doc, t("Awan baru")).doc)}>
          <Plus aria-hidden="true" className="size-4" />
          {t("Tambah awan")}
        </Button>

        <section aria-labelledby="hubungan-sunting" className="rounded-xl border border-border bg-card px-4 py-3">
          <h3 id="hubungan-sunting" className="font-bold text-nila-pekat">
            {t("Hubungan")}
          </h3>
          <ul className="mt-3 flex flex-col gap-3">
            {doc.relations.map((r, i) => (
              <li key={`${r.from}>${r.to}:${i}`} className="flex flex-wrap items-center gap-2">
                <select aria-label={t("Dari konsep")} className={cn(field, "h-10 max-w-44")} value={r.from} onChange={(e) => apply(updateRelation(doc, i, { from: e.target.value }))}>
                  {doc.concepts.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.nama}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={t("Label hubungan {dari} ke {ke}", { dari: nameOf.get(r.from) ?? "", ke: nameOf.get(r.to) ?? "" })}
                  className={cn(field, "h-10 min-w-24 flex-1")}
                  value={r.label}
                  maxLength={200}
                  placeholder={t("mis. membiayai")}
                  onChange={(e) => {
                    const label = e.target.value;
                    update((current) => updateRelation(current, i, { label }), `label:${i}`);
                  }}
                />
                <select aria-label={t("Ke konsep")} className={cn(field, "h-10 max-w-44")} value={r.to} onChange={(e) => apply(updateRelation(doc, i, { to: e.target.value }))}>
                  {doc.concepts.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.nama}
                    </option>
                  ))}
                </select>
                <Button variant="ghost" size="icon" className="tap" aria-label={t("Balik arah panah")} onClick={() => apply(reverseRelation(doc, i))}>
                  <ArrowLeftRight aria-hidden="true" />
                </Button>
                <Button variant="ghost" size="icon" className="tap text-destructive" aria-label={t("Hapus hubungan")} onClick={() => apply(removeRelation(doc, i))}>
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          {doc.concepts.length >= 2 && (
            <Button
              variant="outline"
              size="sm"
              className="tap mt-3 gap-1.5"
              onClick={() => {
                // Pasangan pertama yang belum punya hubungan; label dan ujungnya diubah sesudahnya.
                for (const a of doc.concepts) {
                  for (const b of doc.concepts) {
                    if (a.key !== b.key && !doc.relations.some((r) => r.from === a.key && r.to === b.key)) {
                      apply(addRelation(doc, a.key, b.key, ""));
                      return;
                    }
                  }
                }
              }}
            >
              <Plus aria-hidden="true" className="size-4" />
              {t("Tambah hubungan")}
            </Button>
          )}
        </section>
      </div>
    </div>
  );
}

/** Titik layar menjadi koordinat SVG peta. */
function toSvg(svg: SVGSVGElement, clientX: number, clientY: number) {
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const matrix = svg.getScreenCTM();
  return matrix ? point.matrixTransform(matrix.inverse()) : point;
}

type LayoutNode = MapLayout["nodes"][number];

interface NodeHandlers {
  down: (e: PointerEvent<SVGGElement>, key: string) => void;
  move: (e: PointerEvent<SVGGElement>) => void;
  up: () => void;
  cancel: () => void;
  key: (e: KeyboardEvent<SVGGElement>, node: LayoutNode) => void;
}

const ConceptNode = memo(function ConceptNode({
  node: n,
  dx,
  dy,
  selected,
  handlers,
}: {
  node: LayoutNode;
  dx: number;
  dy: number;
  selected: boolean;
  handlers: NodeHandlers;
}) {
  return (
    <g
      transform={`translate(${n.x + dx} ${n.y + dy})`}
      className="cursor-grab"
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={n.nama}
      onPointerDown={(e) => handlers.down(e, n.key)}
      onPointerMove={handlers.move}
      onPointerUp={handlers.up}
      onPointerCancel={handlers.cancel}
      onKeyDown={(e) => handlers.key(e, n)}
    >
      <rect
        x={-n.w / 2}
        y={-NODE_HEIGHT / 2}
        width={n.w}
        height={NODE_HEIGHT}
        rx={NODE_HEIGHT / 2}
        fill={selected ? "var(--kunyit)" : "var(--card)"}
        stroke={selected ? "var(--kunyit-foreground)" : "var(--nila)"}
        strokeWidth={1.5}
      />
      <text dy={5} fontSize={14} textAnchor="middle" fill={selected ? "var(--kunyit-foreground)" : "var(--nila)"}>
        {n.shown}
      </text>
    </g>
  );
});

function CanvasView({
  doc,
  aiMap,
  apply,
  update,
  selected,
  onSelect,
}: {
  doc: ConceptDoc;
  aiMap: RecordingMap;
  apply: (d: ConceptDoc) => void;
  update: Update;
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const t = useT();
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ key: string; dx: number; dy: number; startX: number; startY: number; moved: boolean } | null>(null);
  const map = useMemo(() => docToRecordingMap(doc, aiMap), [doc, aiMap]);
  // Di kanvas semua awan terbuka, supaya setiap konsep bisa digeser.
  const layout: MapLayout = useMemo(() => layoutRecordingMap(map, new Set(map.clouds.map((c) => c.id))), [map]);
  const nodeOf = useMemo(() => new Map(layout.nodes.map((n) => [n.key, n])), [layout]);
  const boxOf = useMemo(() => new Map(layout.clouds.map((c) => [c.id, c])), [layout]);
  // Saat menggeser, posisi diperbarui paling banyak sekali per bingkai layar, bukan di setiap peristiwa penunjuk:
  // peta besar tidak digambar ulang puluhan kali per bingkai di HP (temuan LOW release-gate bagian 35).
  const frame = useRef<number | null>(null);
  const pendingMove = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);
  const offset = (key: string) => (drag?.key === key ? { x: drag.dx, y: drag.dy } : { x: 0, y: 0 });

  const onPointerDown = (event: PointerEvent<SVGGElement>, key: string) => {
    if (!svg.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = toSvg(svg.current, event.clientX, event.clientY);
    setDrag({ key, dx: 0, dy: 0, startX: p.x, startY: p.y, moved: false });
  };
  const onPointerMove = (event: PointerEvent<SVGGElement>) => {
    if (!drag || !svg.current) return;
    pendingMove.current = toSvg(svg.current, event.clientX, event.clientY);
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const p = pendingMove.current;
      if (!p) return;
      setDrag((current) => {
        if (!current) return current;
        const dx = p.x - current.startX;
        const dy = p.y - current.startY;
        return { ...current, dx, dy, moved: current.moved || Math.hypot(dx, dy) > 4 };
      });
    });
  };
  const stopFrame = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    pendingMove.current = null;
  };
  const onPointerUp = () => {
    // Gerakan terakhir yang belum sempat digambar tetap dihitung.
    const last = pendingMove.current;
    stopFrame();
    if (!drag) return;
    const finalDx = last ? last.x - drag.startX : drag.dx;
    const finalDy = last ? last.y - drag.startY : drag.dy;
    const final = { ...drag, dx: finalDx, dy: finalDy, moved: drag.moved || Math.hypot(finalDx, finalDy) > 4 };
    finish(final);
  };
  const finish = (drag: { key: string; dx: number; dy: number; moved: boolean }) => {
    const node = nodeOf.get(drag.key);
    const box = node ? boxOf.get(node.cloud) : undefined;
    if (drag.moved && node && box) {
      apply(updateConcept(doc, drag.key, { x: Math.round(node.x + drag.dx - box.x), y: Math.round(node.y + drag.dy - box.y) }));
    } else {
      onSelect(selected === drag.key ? null : drag.key);
    }
    setDrag(null);
  };

  const onKey = (e: KeyboardEvent<SVGGElement>, n: LayoutNode) => {
    const isSelected = selected === n.key;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(isSelected ? null : n.key);
      return;
    }
    // Tombol panah menggeser konsep (Shift: lebih jauh), sebagai pengganti seret bagi papan ketik.
    const step = e.shiftKey ? 50 : 10;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    const box = boxOf.get(n.cloud);
    if (!move || !box) return;
    e.preventDefault();
    const x = Math.round(n.x + move[0] - box.x);
    const y = Math.round(n.y + move[1] - box.y);
    update((current) => updateConcept(current, n.key, { x, y }), `posisi:${n.key}`);
  };
  const onCancel = () => {
    stopFrame();
    setDrag(null);
  };

  // Simpul dimemo (`ConceptNode`): saat menggeser hanya simpul yang digeser yang digambar ulang (temuan LOW bagian 38).
  // Penangan selalu memakai versi render terakhir lewat ref, sedangkan objek yang diteruskan ke simpul tetap sama.
  const latest = useRef({ onPointerDown, onPointerMove, onPointerUp, onCancel, onKey });
  useLayoutEffect(() => {
    latest.current = { onPointerDown, onPointerMove, onPointerUp, onCancel, onKey };
  });
  const nodeHandlers = useMemo<NodeHandlers>(
    () => ({
      down: (e, key) => latest.current.onPointerDown(e, key),
      move: (e) => latest.current.onPointerMove(e),
      up: () => latest.current.onPointerUp(),
      cancel: () => latest.current.onCancel(),
      key: (e, n) => latest.current.onKey(e, n),
    }),
    [],
  );

  const vb = layout.viewBox;
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {t("Seret konsep, atau pilih dengan Tab lalu tekan tombol panah, untuk memindahkan posisinya. Klik konsep untuk mengubah nama, definisi, atau awannya.")}
          <Button variant="outline" size="sm" className="tap gap-1.5" onClick={() => apply(clearPositions(doc))}>
            <LocateFixed aria-hidden="true" className="size-4" />
            {t("Tata letak otomatis")}
          </Button>
        </div>
        <svg
          ref={svg}
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          style={{ width: Math.max(vb.w, 600), maxWidth: "none", touchAction: "none" }}
          className="select-none rounded-xl border border-border bg-card"
          role="group"
          aria-label={t("Kanvas peta konsep")}
        >
          <defs>
            <marker id="panah-sunting" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill="var(--nila)" />
            </marker>
          </defs>
          {layout.clouds.map((c) => (
            <g key={c.id}>
              <rect
                x={c.x}
                y={c.y}
                width={c.w}
                height={c.h}
                rx={22}
                fill={c.color < 0 ? "var(--muted)" : `var(--peta-${(c.color % 8) + 1})`}
                fillOpacity={0.07}
                stroke={c.color < 0 ? "var(--muted-foreground)" : `var(--peta-${(c.color % 8) + 1})`}
                strokeOpacity={0.55}
                strokeWidth={1.5}
              />
              <text x={c.x + 18} y={c.y + 26} fontSize={13} fontWeight={700} fill="var(--muted-foreground)">
                {c.judul}
              </text>
            </g>
          ))}
          {layout.edges.map((e, i) => {
            const a = nodeOf.get(e.from);
            const b = nodeOf.get(e.to);
            if (!a || !b) return null;
            const oa = offset(e.from);
            const ob = offset(e.to);
            const x1 = a.x + oa.x;
            const y1 = a.y + oa.y;
            const x2 = b.x + ob.x;
            const y2 = b.y + ob.y;
            // Ujung panah berhenti di tepi simpul tujuan, bukan di tengahnya.
            const len = Math.hypot(x2 - x1, y2 - y1) || 1;
            const cut = Math.min(len / 2, Math.max(b.w / 2, NODE_HEIGHT / 2) * 0.9);
            return (
              <g key={`${e.from}>${e.to}:${i}`}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2 - ((x2 - x1) / len) * cut}
                  y2={y2 - ((y2 - y1) / len) * cut}
                  stroke="var(--muted-foreground)"
                  strokeWidth={1.4}
                  strokeDasharray={e.weak ? "5 4" : undefined}
                  markerEnd="url(#panah-sunting)"
                />
                {e.label && (
                  <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 4} fontSize={11} textAnchor="middle" fill="var(--muted-foreground)">
                    {e.label}
                  </text>
                )}
              </g>
            );
          })}
          {layout.nodes
            .filter((n) => n.kind === "concept")
            .map((n) => {
              const o = offset(n.key);
              return <ConceptNode key={n.key} node={n} dx={o.x} dy={o.y} selected={selected === n.key} handlers={nodeHandlers} />;
            })}
        </svg>
      </div>
      {selected && doc.concepts.some((c) => c.key === selected) && (
        <aside aria-label={t("Konsep terpilih")} className="border-t border-border bg-popover p-4 lg:w-96 lg:border-t-0 lg:border-l">
          <ConceptFields doc={doc} conceptKey={selected} apply={apply} update={update} />
        </aside>
      )}
    </div>
  );
}
