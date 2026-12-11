"use client";

import { ArrowDown, ArrowLeftToLine, ArrowRightToLine, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { memo, useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useT } from "@/lib/i18n/client";
import type { Translate } from "@/lib/i18n/locales";
import type { AiProof } from "@/lib/maps/ai-seal";
import { EditorFrame, MapEditLauncher, useMapEditSession } from "./map-edit-session";
import {
  MAX_MINDMAP_DEPTH,
  MAX_MINDMAP_NODES,
  MIND_MAP_MARKS,
  mindMapDocSchema,
  parseMapDoc,
  type MindMapDoc,
  type MindMapEditNode,
} from "@/lib/maps/edit-doc";
import {
  addChild,
  addSibling,
  findNode,
  flatten,
  indentNode,
  moveInto,
  moveNode,
  outdentNode,
  removeNode,
  updateNode,
} from "@/lib/maps/mindmap-doc";
import { cn } from "@/lib/utils";

/**
 * Penyunting mind map (docs/PLAN.md bagian 35, potongan 2). Mode daftar bertingkat yang sama di HP dan laptop; di
 * laptop simpul juga bisa diseret ke simpul lain. Kunci, simpan otomatis, urungkan, dan riwayat ada di
 * `map-edit-session.tsx`, dipakai bersama penyunting peta konsep.
 */

const COLORS = [1, 2, 3, 4, 5, 6, 7, 8];
const MARK_LABEL = { penting: "Penting", selesai: "Selesai" } as const;

interface Props {
  recordingId: string;
  brainId: string;
  /** Mind map AI saat ini, sebagai isi awal dan untuk "Kembalikan ke versi AI". */
  aiDoc: MindMapDoc;
  sourceHash: string;
  /** Segel server untuk `sourceHash` (docs/PLAN.md bagian 38); `null` bila server belum punya kuncinya. */
  aiSeal: string | null;
  /** Pemilik Collective Brain boleh mengambil alih kunci versi tim. */
  canTakeOver: boolean;
}

const formatMs = (ms: number | null) => {
  if (ms === null) return "";
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

/** "12:05" atau "1:02:30" menjadi milidetik; kosong menjadi `null`; selain itu `undefined` (tidak sah). */
export function parseMs(value: string): number | null | undefined {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d{1,2}(:\d{1,2}){1,2}$/.test(text)) return undefined;
  const parts = text.split(":").map(Number);
  if (parts.slice(1).some((p) => p >= 60)) return undefined;
  const seconds = parts.reduce((total, p) => total * 60 + p, 0);
  return seconds * 1000;
}

/** Alasan mind map belum bisa disimpan: teks kosong, atau melewati batas dokumen (sama dengan pemeriksaan server). */
function mindMapProblem(doc: MindMapDoc, t: Translate): string | null {
  const rows = flatten(doc);
  if (!doc.center.trim() || rows.some(({ node }) => !node.text.trim())) {
    return t("Ada simpul atau pusat yang masih kosong. Isi dulu supaya bisa disimpan.");
  }
  if (rows.length > MAX_MINDMAP_NODES || rows.some(({ depth }) => depth + 1 > MAX_MINDMAP_DEPTH)) {
    return t("Mind map paling banyak {n} simpul dan {d} tingkat. Kurangi atau naikkan tingkat simpul, lalu simpan lagi.", {
      n: MAX_MINDMAP_NODES,
      d: MAX_MINDMAP_DEPTH,
    });
  }
  return parseMapDoc("mindmap", doc).ok ? null : t("Isi peta tidak sah.");
}

const parseMindMap = (value: unknown): MindMapDoc | null => mindMapDocSchema.safeParse(value).data ?? null;

export function MindMapEditor({ recordingId, brainId, aiDoc, sourceHash, aiSeal, canTakeOver }: Props) {
  const t = useT();
  return (
    <MapEditLauncher
      recordingId={recordingId}
      brainId={brainId}
      kind="mindmap"
      aiDoc={aiDoc}
      sourceHash={sourceHash}
      canTakeOver={canTakeOver}
      title={t("Sunting mind map")}
      parseDoc={parseMindMap}
    >
      {({ initial, onClosed }) => (
        <EditorBody recordingId={recordingId} brainId={brainId} aiDoc={aiDoc} aiProof={aiSeal ? { sidik: sourceHash, segel: aiSeal } : null} initial={initial} onClosed={onClosed} />
      )}
    </MapEditLauncher>
  );
}

function EditorBody({
  recordingId,
  brainId,
  aiDoc,
  aiProof,
  initial,
  onClosed,
}: {
  recordingId: string;
  brainId: string;
  aiDoc: MindMapDoc;
  aiProof: AiProof | null;
  initial: { doc: MindMapDoc; version: number };
  onClosed: () => void;
}) {
  const t = useT();
  const session = useMapEditSession({
    recordingId,
    brainId,
    kind: "mindmap",
    initial,
    onClosed,
    blocker: (doc: MindMapDoc) => mindMapProblem(doc, t),
    parseDoc: parseMindMap,
    aiDoc,
    aiProof,
  });
  const { doc, apply, update } = session;
  const [selected, setSelected] = useState<string | null>(initial.doc.branches[0]?.id ?? null);
  const [dragging, setDragging] = useState<string | null>(null);
  const draggingRef = useRef<string | null>(null);
  const rows = flatten(doc);
  const node = selected ? findNode(doc.branches, selected) : null;

  // Callback stabil untuk baris `memo`: mengetik di satu baris tidak merender ulang seluruh daftar. Ketikan beruntun di
  // satu simpul menjadi satu entri urungkan.
  const onText = useCallback((id: string, text: string) => update((current) => updateNode(current, id, { text }), `teks:${id}`), [update]);
  const onDragStart = useCallback((id: string) => {
    draggingRef.current = id;
    setDragging(id);
  }, []);
  const onDragEnd = useCallback(() => {
    draggingRef.current = null;
    setDragging(null);
  }, []);
  const onDropInto = useCallback(
    (into: string | null) => {
      const id = draggingRef.current;
      draggingRef.current = null;
      setDragging(null);
      if (id && id !== into) update((current) => moveInto(current, id, into));
    },
    [update],
  );

  return (
    <EditorFrame
      title={t("Sunting mind map")}
      session={session}
      aiDoc={aiDoc}
      revertQuestion={t("Kembalikan mind map ke versi AI? Suntinganmu bisa dipulihkan lagi lewat Urungkan atau Riwayat.")}
    >
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        <label className="flex flex-col gap-1 text-sm font-semibold text-nila-pekat">
          {t("Pusat")}
          <input
            className="h-11 rounded-lg border border-input bg-card px-3 text-base font-bold text-foreground"
            value={doc.center}
            maxLength={300}
            onChange={(e) => {
              const center = e.target.value;
              update((current) => ({ ...current, center }), "pusat");
            }}
          />
        </label>

        <ul aria-label={t("Cabang mind map")} className="mt-4 flex flex-col gap-1" onDragOver={(e) => e.preventDefault()}>
          {rows.map(({ node: row, depth }) => (
            <OutlineRow
              key={row.id}
              node={row}
              depth={depth}
              selected={selected === row.id}
              dragging={dragging === row.id}
              onSelect={setSelected}
              onText={onText}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDropInto={onDropInto}
            />
          ))}
        </ul>
        <div
          className="mt-2 rounded-lg border border-dashed border-input px-3 py-2 text-center text-sm text-muted-foreground"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onDropInto(null);
          }}
        >
          <button
            type="button"
            className="tap inline-flex items-center gap-1 font-semibold text-nila"
            onClick={() => {
              const added = addChild(doc, null, t("Cabang baru"));
              apply(added.doc);
              setSelected(added.id);
            }}
          >
            <Plus aria-hidden="true" className="size-4" />
            {t("Tambah cabang")}
          </button>
          <span className="hidden sm:inline"> {t("atau seret simpul ke sini untuk menjadikannya cabang")}</span>
        </div>
      </div>

      {node && <NodeToolbar key={node.id} node={node} doc={doc} onApply={apply} onSelect={setSelected} onUpdate={update} />}
    </EditorFrame>
  );
}

/**
 * Satu baris mode daftar. Dibungkus `memo` dengan callback stabil, jadi mengetik di satu baris hanya merender ulang
 * baris itu.
 */
const OutlineRow = memo(function OutlineRow({
  node,
  depth,
  selected,
  dragging,
  onSelect,
  onText,
  onDragStart,
  onDragEnd,
  onDropInto,
}: {
  node: MindMapEditNode;
  depth: number;
  selected: boolean;
  dragging: boolean;
  onSelect: (id: string) => void;
  onText: (id: string, text: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDropInto: (into: string | null) => void;
}) {
  const t = useT();
  return (
    <li
      draggable
      onDragStart={(e) => {
        onDragStart(node.id);
        e.dataTransfer.setData("text/plain", node.id);
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDropInto(node.id);
      }}
      style={{ marginLeft: `${Math.min(depth, 6) * 1.25}rem` }}
      className={cn(
        "flex items-start gap-2 rounded-lg border px-2 py-1.5",
        selected ? "border-nila bg-secondary" : "border-transparent hover:border-border",
        dragging && "opacity-50",
      )}
      onClick={() => onSelect(node.id)}
    >
      {node.color && (
        <span aria-hidden="true" className="mt-3 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: `var(--peta-${node.color})` }} />
      )}
      <textarea
        aria-label={t("Teks simpul")}
        rows={1}
        value={node.text}
        maxLength={1000}
        onFocus={() => onSelect(node.id)}
        onChange={(e) => onText(node.id, e.target.value)}
        className={cn(
          "field-sizing-content min-h-9 w-full resize-none rounded-md border border-transparent bg-transparent px-2 py-1.5 text-[15px] leading-snug outline-none focus:border-input focus:bg-card",
          depth === 0 && "font-bold text-nila-pekat",
        )}
      />
      {node.marks?.map((mark) => (
        <span key={mark} className="mt-2 shrink-0 rounded bg-secondary px-1.5 py-0.5 text-xs font-bold text-secondary-foreground">
          {t(MARK_LABEL[mark])}
        </span>
      ))}
    </li>
  );
});

function NodeToolbar({
  node,
  doc,
  onApply,
  onSelect,
  onUpdate,
}: {
  node: MindMapEditNode;
  doc: MindMapDoc;
  onApply: (next: MindMapDoc) => void;
  onSelect: (id: string | null) => void;
  /** Perubahan yang digabung per kolom (catatan, menit) supaya satu urungkan membatalkan satu isian. */
  onUpdate: (change: (current: MindMapDoc) => MindMapDoc, merge?: string) => void;
}) {
  const t = useT();
  const [time, setTime] = useState(formatMs(node.ms));
  const [timeError, setTimeError] = useState(false);
  // Menit berubah dari luar isian (urungkan, pulihkan versi): isian disesuaikan saat render, tanpa memasang ulang.
  const [seenMs, setSeenMs] = useState(node.ms);
  if (seenMs !== node.ms) {
    setSeenMs(node.ms);
    if (parseMs(time) !== node.ms) {
      setTime(formatMs(node.ms));
      setTimeError(false);
    }
  }
  const rows = flatten(doc).filter(({ node: row }) => row.id !== node.id && !findNode(node.children, row.id));
  const icon = "tap";
  const [confirm, confirmDialog] = useConfirm();
  return (
    <section
      aria-label={t("Aksi simpul terpilih")}
      className="max-h-[45dvh] overflow-y-auto border-t border-border bg-popover px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6"
    >
      {confirmDialog}
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="outline" size="sm" className={icon} onClick={() => {
          const added = addChild(doc, node.id, t("Ranting baru"));
          onApply(added.doc);
          onSelect(added.id);
        }}>
          <Plus aria-hidden="true" className="size-4" />
          {t("Ranting")}
        </Button>
        <Button variant="outline" size="sm" className={icon} onClick={() => {
          const added = addSibling(doc, node.id, t("Simpul baru"));
          onApply(added.doc);
          onSelect(added.id);
        }}>
          <Plus aria-hidden="true" className="size-4" />
          {t("Di bawahnya")}
        </Button>
        <Button variant="ghost" size="icon" className={icon} onClick={() => onApply(moveNode(doc, node.id, -1))} aria-label={t("Naikkan urutan")}>
          <ArrowUp aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" className={icon} onClick={() => onApply(moveNode(doc, node.id, 1))} aria-label={t("Turunkan urutan")}>
          <ArrowDown aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" className={icon} onClick={() => onApply(outdentNode(doc, node.id))} aria-label={t("Naikkan tingkat")}>
          <ArrowLeftToLine aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" className={icon} onClick={() => onApply(indentNode(doc, node.id))} aria-label={t("Jadikan ranting simpul di atasnya")}>
          <ArrowRightToLine aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className={cn(icon, "ml-auto text-destructive")}
          onClick={async () => {
            const many = node.children.length > 0;
            const question = t("Hapus simpul ini beserta {n} rantingnya?", { n: flatten({ ...doc, branches: node.children }).length });
            if (!many || (await confirm(question, { confirmLabel: t("Hapus"), destructive: true }))) {
              const id = node.id;
              onUpdate((current) => removeNode(current, id));
              onSelect(null);
            }
          }}
          aria-label={t("Hapus simpul")}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t("Pindah ke")}
          <select
            className="h-10 rounded-lg border border-input bg-card px-2 text-sm font-normal"
            value=""
            onChange={(e) => {
              const into = e.target.value === "__akar" ? null : e.target.value;
              onApply(moveInto(doc, node.id, into));
            }}
          >
            <option value="" disabled>
              {t("Pilih simpul tujuan…")}
            </option>
            <option value="__akar">{t("Jadikan cabang utama")}</option>
            {rows.map(({ node: row, depth }) => (
              <option key={row.id} value={row.id}>
                {" ".repeat(depth * 2)}
                {row.text.slice(0, 60)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t("Menit rekaman (mis. 12:05)")}
          <input
            className={cn("h-10 rounded-lg border bg-card px-2 text-sm font-normal", timeError ? "border-destructive" : "border-input")}
            value={time}
            inputMode="numeric"
            onChange={(e) => {
              setTime(e.target.value);
              const ms = parseMs(e.target.value);
              setTimeError(ms === undefined);
              if (ms !== undefined && ms !== node.ms) onUpdate((current) => updateNode(current, node.id, { ms }), `menit:${node.id}`);
            }}
          />
        </label>
      </div>

      <fieldset className="mt-3 flex flex-wrap items-center gap-2">
        <legend className="mb-1 text-sm font-semibold">{t("Warna dan penanda")}</legend>
        <button
          type="button"
          aria-label={t("Tanpa warna")}
          aria-pressed={!node.color}
          className="tap flex size-7 items-center justify-center rounded-full border border-input"
          onClick={() => onApply(updateNode(doc, node.id, { color: undefined }))}
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
        {COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={t("Warna {n}", { n: color })}
            aria-pressed={node.color === color}
            className={cn("tap size-7 rounded-full border-2", node.color === color ? "border-foreground" : "border-transparent")}
            style={{ backgroundColor: `var(--peta-${color})` }}
            onClick={() => onApply(updateNode(doc, node.id, { color }))}
          />
        ))}
        {MIND_MAP_MARKS.map((mark) => {
          const on = node.marks?.includes(mark) ?? false;
          return (
            <button
              key={mark}
              type="button"
              aria-pressed={on}
              className={cn("tap rounded-md border px-2 py-1 text-xs font-bold", on ? "border-nila bg-secondary text-nila-pekat" : "border-input")}
              onClick={() => {
                const marks = on ? (node.marks ?? []).filter((m) => m !== mark) : [...(node.marks ?? []), mark];
                onApply(updateNode(doc, node.id, { marks: marks.length ? marks : undefined }));
              }}
            >
              {t(MARK_LABEL[mark])}
            </button>
          );
        })}
      </fieldset>

      <label className="mt-3 flex flex-col gap-1 text-sm font-semibold">
        {t("Catatan")}
        <textarea
          className="min-h-16 rounded-lg border border-input bg-card px-2 py-1.5 text-sm font-normal"
          value={node.note ?? ""}
          maxLength={2000}
          onChange={(e) => {
            const note = e.target.value || undefined;
            onUpdate((current) => updateNode(current, node.id, { note }), `catatan:${node.id}`);
          }}
        />
      </label>
    </section>
  );
}
