"use client";

import {
  ArrowDown,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUp,
  Check,
  History,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import { MIND_MAP_MARKS, type MindMapDoc, type MindMapEditNode } from "@/lib/maps/edit-doc";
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
import { formatDateTime } from "@/lib/recordings/format";
import { cn } from "@/lib/utils";

/**
 * Penyunting mind map (docs/PLAN.md bagian 35, potongan 2). Mode daftar bertingkat yang sama di HP dan laptop; di
 * laptop simpul juga bisa diseret ke simpul lain. Kunci diambil saat dibuka, diperpanjang tiap 30 detik selama ada
 * aktivitas, dan dilepas saat selesai, setelah 2 menit tanpa aktivitas, atau saat tab ditutup. Simpan otomatis
 * setelah jeda 1,5 detik, dengan pemeriksaan `version` di server.
 */

const SAVE_DELAY_MS = 1500;
const RENEW_MS = 30_000;
const IDLE_MS = 2 * 60_000;
const COLORS = [1, 2, 3, 4, 5, 6, 7, 8];
const MARK_LABEL = { penting: "Penting", selesai: "Selesai" } as const;

type Status = "tersimpan" | "menunggu" | "menyimpan" | "galat";

interface Props {
  recordingId: string;
  brainId: string;
  /** Mind map AI saat ini, sebagai isi awal dan untuk "Kembalikan ke versi AI". */
  aiDoc: MindMapDoc;
  sourceHash: string;
  /** Pemilik Collective Brain boleh mengambil alih kunci versi tim. */
  canTakeOver: boolean;
}

interface VersionItem {
  id: string;
  version: number;
  savedBy: string | null;
  savedAt: string;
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

/** Teks pusat atau simpul yang kosong tidak bisa disimpan (skema dokumen mensyaratkan teks). */
function hasEmptyText(doc: MindMapDoc): boolean {
  return !doc.center.trim() || flatten(doc).some(({ node }) => !node.text.trim());
}

async function call(recordingId: string, body: Record<string, unknown>): Promise<Response> {
  return fetch(`/api/recordings/${recordingId}/peta`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function errorOf(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string" ? body.error : fallback;
}

export function MindMapEditor({ recordingId, brainId, aiDoc, sourceHash, canTakeOver }: Props) {
  const t = useT();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [opening, setOpening] = useState(false);
  const [lockedBy, setLockedBy] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [session, setSession] = useState<{ doc: MindMapDoc; version: number } | null>(null);
  const target = { brainId, kind: "mindmap" as const };

  async function open(takeOver = false) {
    setOpening(true);
    setOpenError(null);
    setLockedBy(null);
    try {
      const response = await call(recordingId, takeOver ? { aksi: "ambil-alih", ...target } : { aksi: "kunci", ...target, awal: aiDoc, sidik: sourceHash });
      if (response.status === 423) {
        const body = (await response.json().catch(() => null)) as { terkunci?: unknown } | null;
        setLockedBy(typeof body?.terkunci === "string" && body.terkunci ? body.terkunci : t("orang lain"));
        return;
      }
      if (!response.ok) throw new Error(t(await errorOf(response, "Penyunting gagal dibuka. Coba lagi.")));
      const body = (await response.json()) as { edit: { doc: MindMapDoc; version: number } };
      setSession({ doc: body.edit.doc, version: body.edit.version });
      requestAnimationFrame(() => dialog.current?.showModal());
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : t("Penyunting gagal dibuka. Coba lagi."));
    } finally {
      setOpening(false);
    }
  }

  const closed = useCallback(() => {
    dialog.current?.close();
    setSession(null);
    router.refresh();
  }, [router]);

  return (
    <>
      <span className="flex flex-col items-end gap-1">
        <Button variant="outline" size="sm" className="tap gap-1.5" onClick={() => void open()} disabled={opening}>
          {opening ? <Spinner className="size-3.5" /> : <Pencil aria-hidden="true" className="size-3.5" />}
          {t("Sunting")}
        </Button>
        {lockedBy && (
          <span role="status" className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
            {t("Sedang disunting {nama}.", { nama: lockedBy })}
            {canTakeOver && (
              <button type="button" className="tap font-semibold text-nila underline" onClick={() => void open(true)}>
                {t("Ambil alih")}
              </button>
            )}
          </span>
        )}
        {openError && (
          <span role="alert" className="text-xs font-medium text-destructive">
            {openError}
          </span>
        )}
      </span>
      <dialog
        ref={dialog}
        aria-label={t("Sunting mind map")}
        onCancel={(e) => e.preventDefault()}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-0 text-foreground backdrop:bg-black/40"
      >
        {session && (
          <EditorBody
            recordingId={recordingId}
            brainId={brainId}
            aiDoc={aiDoc}
            initial={session}
            onClosed={closed}
          />
        )}
      </dialog>
    </>
  );
}

function EditorBody({
  recordingId,
  brainId,
  aiDoc,
  initial,
  onClosed,
}: {
  recordingId: string;
  brainId: string;
  aiDoc: MindMapDoc;
  initial: { doc: MindMapDoc; version: number };
  onClosed: () => void;
}) {
  const t = useT();
  const [doc, setDoc] = useState(initial.doc);
  const [past, setPast] = useState<MindMapDoc[]>([]);
  const [future, setFuture] = useState<MindMapDoc[]>([]);
  const [selected, setSelected] = useState<string | null>(initial.doc.branches[0]?.id ?? null);
  const [status, setStatus] = useState<Status>("tersimpan");
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<VersionItem[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const version = useRef(initial.version);
  const saved = useRef(initial.doc);
  const saving = useRef(false);
  const latest = useRef(doc);
  // Diisi saat efek aktivitas dipasang (di bawah), bukan saat render.
  const lastActivity = useRef(0);
  const stopped = useRef(false);
  useEffect(() => {
    latest.current = doc;
  }, [doc]);
  const target = { brainId, kind: "mindmap" as const };

  /** Perubahan dokumen yang bisa diurungkan. */
  const apply = (next: MindMapDoc) => {
    if (next === doc) return;
    setPast((p) => [...p.slice(-99), doc]);
    setFuture([]);
    setDoc(next);
  };
  const undo = () => {
    const previous = past.at(-1);
    if (!previous) return;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [doc, ...f]);
    setDoc(previous);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, doc]);
    setDoc(next);
  };

  const save = useCallback(
    async (extra: { lepas?: boolean } = {}) => {
      if (saving.current || stopped.current) return;
      const sending = latest.current;
      if (sending === saved.current && !extra.lepas) {
        setStatus("tersimpan");
        return;
      }
      if (hasEmptyText(sending)) {
        setStatus("menunggu");
        setError(t("Ada simpul atau pusat yang masih kosong. Isi dulu supaya bisa disimpan."));
        return;
      }
      saving.current = true;
      setStatus("menyimpan");
      try {
        if (sending !== saved.current) {
          const response = await call(recordingId, { aksi: "simpan", ...target, doc: sending, versi: version.current });
          if (!response.ok) {
            stopped.current = response.status === 409 || response.status === 403;
            throw new Error(t(await errorOf(response, "Peta gagal disimpan. Coba lagi.")));
          }
          const body = (await response.json()) as { versi: number };
          version.current = body.versi;
          saved.current = sending;
        }
        setError(null);
        setStatus(latest.current === saved.current ? "tersimpan" : "menunggu");
      } catch (cause) {
        setStatus("galat");
        setError(cause instanceof Error ? cause.message : t("Peta gagal disimpan. Coba lagi."));
      } finally {
        saving.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recordingId, brainId],
  );

  // Simpan otomatis setelah jeda.
  useEffect(() => {
    if (doc === saved.current || stopped.current) return;
    setStatus("menunggu");
    const timer = setTimeout(() => void save(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [doc, save, status]);

  // Perpanjang kunci selama ada aktivitas; lepas setelah 2 menit tanpa aktivitas atau saat tab ditutup.
  useEffect(() => {
    const touch = () => {
      lastActivity.current = Date.now();
    };
    touch();
    const events = ["keydown", "pointerdown", "input"] as const;
    events.forEach((e) => window.addEventListener(e, touch, true));
    const timer = setInterval(async () => {
      if (stopped.current) return;
      if (Date.now() - lastActivity.current > IDLE_MS) {
        await save();
        stopped.current = true;
        await call(recordingId, { aksi: "lepas", ...target }).catch(() => null);
        setStatus("galat");
        setError(t("Penyunting ditutup karena 2 menit tanpa aktivitas, supaya orang lain bisa menyunting. Buka lagi untuk melanjutkan."));
        return;
      }
      const response = await call(recordingId, { aksi: "perpanjang", ...target }).catch(() => null);
      if (response && !response.ok) {
        stopped.current = true;
        setStatus("galat");
        setError(t(await errorOf(response, "Kunci menyunting sudah lepas. Buka penyunting lagi.")));
      }
    }, RENEW_MS);
    const leave = () => {
      if (stopped.current) return;
      const body =
        latest.current !== saved.current
          ? { aksi: "simpan", ...target, doc: latest.current, versi: version.current, lepas: true }
          : { aksi: "lepas", ...target };
      navigator.sendBeacon(`/api/recordings/${recordingId}/peta`, new Blob([JSON.stringify(body)], { type: "application/json" }));
    };
    window.addEventListener("pagehide", leave);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch, true));
      clearInterval(timer);
      window.removeEventListener("pagehide", leave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordingId, brainId, save]);

  // Urungkan dan ulangi lewat papan ketik.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function finish() {
    await save();
    if (!stopped.current) await call(recordingId, { aksi: "lepas", ...target }).catch(() => null);
    stopped.current = true;
    onClosed();
  }

  async function showHistory() {
    setHistoryOpen((v) => !v);
    if (versions) return;
    const response = await call(recordingId, { aksi: "riwayat", ...target }).catch(() => null);
    if (response?.ok) setVersions(((await response.json()) as { versi: VersionItem[] }).versi);
  }

  async function restore(versionId: string) {
    const response = await call(recordingId, { aksi: "buka-versi", ...target, versiId: versionId }).catch(() => null);
    if (!response?.ok) {
      setError(t("Versi ini gagal dibuka."));
      return;
    }
    apply(((await response.json()) as { doc: MindMapDoc }).doc);
    setHistoryOpen(false);
  }

  const rows = flatten(doc);
  const node = selected ? findNode(doc.branches, selected) : null;
  const statusText: Record<Status, string> = {
    tersimpan: t("Tersimpan"),
    menunggu: t("Belum tersimpan"),
    menyimpan: t("Menyimpan…"),
    galat: t("Tidak tersimpan"),
  };

  const onDrop = (event: DragEvent, into: string | null) => {
    event.preventDefault();
    const id = dragging ?? event.dataTransfer.getData("text/plain");
    setDragging(null);
    if (id && id !== into) apply(moveInto(doc, id, into));
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-4 py-3 sm:px-6">
        <h2 className="mr-auto text-lg font-bold text-nila-pekat">{t("Sunting mind map")}</h2>
        <span role="status" className={cn("text-sm", status === "galat" ? "text-destructive" : "text-muted-foreground")}>
          {status === "menyimpan" && <Spinner className="mr-1 inline size-3.5" />}
          {statusText[status]}
        </span>
        <Button variant="ghost" size="icon" className="tap" onClick={undo} disabled={past.length === 0} aria-label={t("Urungkan")}>
          <Undo2 aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" className="tap" onClick={redo} disabled={future.length === 0} aria-label={t("Ulangi")}>
          <Redo2 aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="sm" className="tap gap-1.5" onClick={() => void showHistory()} aria-expanded={historyOpen}>
          <History aria-hidden="true" className="size-4" />
          {t("Riwayat")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="tap gap-1.5"
          onClick={() => {
            if (window.confirm(t("Kembalikan mind map ke versi AI? Suntinganmu bisa dipulihkan lagi lewat Urungkan atau Riwayat."))) apply(aiDoc);
          }}
        >
          <RotateCcw aria-hidden="true" className="size-4" />
          {t("Kembalikan ke versi AI")}
        </Button>
        <Button size="sm" className="tap gap-1.5" onClick={() => void finish()}>
          <Check aria-hidden="true" className="size-4" />
          {t("Selesai menyunting")}
        </Button>
      </header>

      {error && (
        <p role="alert" className="border-b border-border bg-accent px-4 py-2 text-sm text-accent-foreground sm:px-6">
          {error}
        </p>
      )}

      {historyOpen && (
        <section aria-label={t("Riwayat suntingan")} className="border-b border-border bg-popover px-4 py-3 sm:px-6">
          {versions === null ? (
            <Spinner className="size-4" />
          ) : versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("Belum ada riwayat.")}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {formatDateTime(v.savedAt, t)} {v.savedBy ? `— ${v.savedBy}` : ""}
                  </span>
                  <Button variant="outline" size="sm" className="tap" onClick={() => void restore(v.id)}>
                    {t("Pulihkan")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        <label className="flex flex-col gap-1 text-sm font-semibold text-nila-pekat">
          {t("Pusat")}
          <input
            className="h-11 rounded-lg border border-input bg-card px-3 text-base font-bold text-foreground"
            value={doc.center}
            maxLength={300}
            onChange={(e) => apply({ ...doc, center: e.target.value })}
          />
        </label>

        <ul aria-label={t("Cabang mind map")} className="mt-4 flex flex-col gap-1" onDragOver={(e) => e.preventDefault()}>
          {rows.map(({ node: row, depth }) => (
            <li
              key={row.id}
              draggable
              onDragStart={(e) => {
                setDragging(row.id);
                e.dataTransfer.setData("text/plain", row.id);
              }}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => onDrop(e, row.id)}
              style={{ marginLeft: `${Math.min(depth, 6) * 1.25}rem` }}
              className={cn(
                "flex items-start gap-2 rounded-lg border px-2 py-1.5",
                selected === row.id ? "border-nila bg-secondary" : "border-transparent hover:border-border",
                dragging === row.id && "opacity-50",
              )}
              onClick={() => setSelected(row.id)}
            >
              {row.color && (
                <span aria-hidden="true" className="mt-3 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: `var(--peta-${row.color})` }} />
              )}
              <textarea
                aria-label={t("Teks simpul")}
                rows={1}
                value={row.text}
                maxLength={1000}
                onFocus={() => setSelected(row.id)}
                onChange={(e) => apply(updateNode(doc, row.id, { text: e.target.value }))}
                className={cn(
                  "field-sizing-content min-h-9 w-full resize-none rounded-md border border-transparent bg-transparent px-2 py-1.5 text-[15px] leading-snug outline-none focus:border-input focus:bg-card",
                  depth === 0 && "font-bold text-nila-pekat",
                )}
              />
              {row.marks?.map((mark) => (
                <span key={mark} className="mt-2 shrink-0 rounded bg-secondary px-1.5 py-0.5 text-xs font-bold text-secondary-foreground">
                  {t(MARK_LABEL[mark])}
                </span>
              ))}
            </li>
          ))}
        </ul>
        <div
          className="mt-2 rounded-lg border border-dashed border-input px-3 py-2 text-center text-sm text-muted-foreground"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => onDrop(e, null)}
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

      {node && (
        <NodeToolbar
          key={node.id}
          node={node}
          doc={doc}
          onApply={apply}
          onSelect={setSelected}
        />
      )}
    </div>
  );
}

function NodeToolbar({
  node,
  doc,
  onApply,
  onSelect,
}: {
  node: MindMapEditNode;
  doc: MindMapDoc;
  onApply: (next: MindMapDoc) => void;
  onSelect: (id: string | null) => void;
}) {
  const t = useT();
  const [time, setTime] = useState(formatMs(node.ms));
  const [timeError, setTimeError] = useState(false);
  const rows = flatten(doc).filter(({ node: row }) => row.id !== node.id && !findNode(node.children, row.id));
  const icon = "tap";
  return (
    <section
      aria-label={t("Aksi simpul terpilih")}
      className="max-h-[45dvh] overflow-y-auto border-t border-border bg-popover px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6"
    >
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
          onClick={() => {
            const many = node.children.length > 0;
            if (!many || window.confirm(t("Hapus simpul ini beserta {n} rantingnya?", { n: flatten({ ...doc, branches: node.children }).length }))) {
              onApply(removeNode(doc, node.id));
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
              if (ms !== undefined && ms !== node.ms) onApply(updateNode(doc, node.id, { ms }));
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
          onChange={(e) => onApply(updateNode(doc, node.id, { note: e.target.value || undefined }))}
        />
      </label>
    </section>
  );
}
