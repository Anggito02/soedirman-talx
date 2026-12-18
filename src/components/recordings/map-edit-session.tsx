"use client";

import { Check, History, Pencil, Redo2, RotateCcw, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import type { AiProof } from "@/lib/maps/ai-seal";
import type { MapKind } from "@/lib/maps/edit-doc";
import { formatDateTime } from "@/lib/recordings/format";
import { cn } from "@/lib/utils";

/**
 * Bagian bersama penyunting mind map dan peta konsep (docs/PLAN.md bagian 35):
 * - `MapEditLauncher`: tombol "Sunting", pengambilan kunci (atau "Sedang disunting …" dan "Ambil alih"), dan dialog
 *   layar penuh;
 * - `useMapEditSession`: simpan otomatis setelah jeda 1,5 detik dengan pemeriksaan `version`, perpanjangan kunci tiap
 *   30 detik selama ada aktivitas, pelepasan setelah 2 menit tanpa aktivitas atau saat tab ditutup, urungkan dan
 *   ulangi, serta riwayat;
 * - `EditorFrame`: header (status, urungkan, ulangi, riwayat, kembalikan ke versi AI, selesai) dan panel riwayat.
 *
 * Perbaikan release-gate bagian 35 (27 November 2026):
 * - "Selesai menyunting" menunggu simpan yang berjalan dan tidak menutup penyunting bila perubahan belum tersimpan;
 *   pengguna memilih menunggu atau menutup tanpa menyimpan;
 * - setelah simpan gagal, dokumen yang sama tidak dicoba ulang otomatis; perubahan berikutnya memicu simpan lagi;
 * - interval kunci tidak tumpang-tindih dan galatnya ditangani; kunci hanya dilepas karena diam bila semuanya tersimpan;
 * - Ctrl+Z di kolom teks memakai urungkan bawaan kolom; ketikan beruntun di satu kolom menjadi satu entri riwayat;
 * - respons server divalidasi sebelum dipakai.
 */

const SAVE_DELAY_MS = 1500;
const RENEW_MS = 30_000;
const IDLE_MS = 2 * 60_000;
/** Perubahan beruntun dengan kunci gabung yang sama dalam jeda ini menjadi satu entri urungkan. */
const MERGE_MS = 1500;
const MAX_UNDO = 100;

export type SaveStatus = "tersimpan" | "menunggu" | "menyimpan" | "galat";

const versionItem = z.object({ id: z.string(), version: z.number(), savedBy: z.string().nullable(), savedAt: z.string() });
export type VersionItem = z.infer<typeof versionItem>;

const lockResponse = z.object({ edit: z.object({ doc: z.unknown(), version: z.number().int().min(1) }) });
const saveResponse = z.object({ versi: z.number().int().min(1) });
const historyResponse = z.object({ versi: z.array(versionItem) });
const versionResponse = z.object({ doc: z.unknown() });
const errorResponse = z.object({ error: z.string() });
const lockedResponse = z.object({ terkunci: z.string() });

export async function callMap(recordingId: string, body: Record<string, unknown>): Promise<Response> {
  return fetch(`/api/recordings/${recordingId}/peta`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Isi JSON respons yang divalidasi; `null` bila bentuknya lain (mis. halaman galat dari proksi). */
export async function readJson<T>(response: Response, schema: z.ZodType<T>): Promise<T | null> {
  const parsed = schema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data : null;
}

async function errorOf(response: Response, fallback: string): Promise<string> {
  return (await readJson(response, errorResponse))?.error ?? fallback;
}

/** Kunci penyunting: versi dokumen dari server, divalidasi skema jenis petanya. */
export async function readLock<D>(response: Response, parseDoc: (value: unknown) => D | null): Promise<{ doc: D; version: number } | null> {
  const body = await readJson(response, lockResponse);
  const doc = body ? parseDoc(body.edit.doc) : null;
  return body && doc ? { doc, version: body.edit.version } : null;
}

export function MapEditLauncher<D>({
  recordingId,
  brainId,
  kind,
  aiDoc,
  sourceHash,
  canTakeOver,
  title,
  parseDoc,
  children,
}: {
  recordingId: string;
  brainId: string;
  kind: MapKind;
  aiDoc: D;
  sourceHash: string;
  canTakeOver: boolean;
  title: string;
  parseDoc: (value: unknown) => D | null;
  children: (session: { initial: { doc: D; version: number }; onClosed: () => void }) => ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [opening, setOpening] = useState(false);
  const [lockedBy, setLockedBy] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [session, setSession] = useState<{ doc: D; version: number } | null>(null);

  async function open(takeOver = false) {
    setOpening(true);
    setOpenError(null);
    setLockedBy(null);
    try {
      const target = { brainId, kind };
      const response = await callMap(recordingId, takeOver ? { aksi: "ambil-alih", ...target } : { aksi: "kunci", ...target, awal: aiDoc, sidik: sourceHash });
      if (response.status === 423) {
        setLockedBy((await readJson(response, lockedResponse))?.terkunci || t("orang lain"));
        return;
      }
      if (!response.ok) throw new Error(t(await errorOf(response, "Penyunting gagal dibuka. Coba lagi.")));
      const lock = await readLock(response, parseDoc);
      if (!lock) throw new Error(t("Penyunting gagal dibuka. Coba lagi."));
      setSession(lock);
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : t("Penyunting gagal dibuka. Coba lagi."));
    } finally {
      setOpening(false);
    }
  }

  // Dialog mengikuti sesi: terbuka saat kunci didapat, tertutup saat sesi selesai.
  const isOpen = session !== null;
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (isOpen && !el.open) el.showModal();
    if (!isOpen && el.open) el.close();
  }, [isOpen]);

  const onClosed = useCallback(() => {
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
        aria-label={title}
        onCancel={(e) => e.preventDefault()}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-0 text-foreground backdrop:bg-black/40"
      >
        {session && children({ initial: session, onClosed })}
      </dialog>
    </>
  );
}

// ---------- Riwayat urungkan ----------

interface History<D> {
  present: D;
  past: D[];
  future: D[];
  /** Kunci gabung perubahan terakhir dan waktunya (mis. ketikan di satu kolom). */
  merge: string | null;
  mergeAt: number;
}

type HistoryAction<D> =
  | { type: "update"; update: (current: D) => D; merge: string | null; now: number }
  | { type: "undo" }
  | { type: "redo" };

function historyReducer<D>(state: History<D>, action: HistoryAction<D>): History<D> {
  switch (action.type) {
    case "update": {
      const next = action.update(state.present);
      if (next === state.present) return state;
      if (action.merge !== null && action.merge === state.merge && action.now - state.mergeAt < MERGE_MS) {
        return { ...state, present: next, mergeAt: action.now };
      }
      return { present: next, past: [...state.past.slice(-(MAX_UNDO - 1)), state.present], future: [], merge: action.merge, mergeAt: action.now };
    }
    case "undo": {
      const previous = state.past.at(-1);
      if (previous === undefined) return state;
      return { present: previous, past: state.past.slice(0, -1), future: [state.present, ...state.future], merge: null, mergeAt: 0 };
    }
    case "redo": {
      const next = state.future[0];
      if (next === undefined) return state;
      return { present: next, past: [...state.past, state.present], future: state.future.slice(1), merge: null, mergeAt: 0 };
    }
  }
}

/** Kolom teks yang punya urungkan bawaan sendiri. */
const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

export interface MapEditSession<D> {
  doc: D;
  /** Mengubah dokumen; `merge` menggabungkan perubahan beruntun (mis. `teks:<id>`) ke satu entri urungkan. Stabil. */
  update: (change: (current: D) => D, merge?: string) => void;
  /** Mengganti seluruh dokumen (mis. pulihkan versi atau kembalikan ke versi AI). Stabil. */
  apply: (next: D) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  status: SaveStatus;
  error: string | null;
  /** Perpanjangan kunci gagal berulang karena jaringan: peringatan sebelum kunci 2 menit habis. */
  connectionLost: boolean;
  /** "Selesai menyunting" tertahan karena ada perubahan yang belum tersimpan. */
  unsavedOnFinish: boolean;
  finishing: boolean;
  finish: () => Promise<void>;
  /** Menutup penyunting tanpa menyimpan perubahan yang belum tersimpan. */
  discard: () => Promise<void>;
  historyOpen: boolean;
  toggleHistory: () => Promise<void>;
  versions: VersionItem[] | null;
  restore: (versionId: string) => Promise<void>;
}

export function useMapEditSession<D>({
  recordingId,
  brainId,
  kind,
  initial,
  onClosed,
  blocker,
  parseDoc,
  aiDoc,
  aiProof,
}: {
  recordingId: string;
  brainId: string;
  kind: MapKind;
  initial: { doc: D; version: number };
  onClosed: () => void;
  /**
   * Versi AI saat ini. Dokumen yang sama dengannya dikirim bersama `aiProof` (sidik dan segel server), dan server yang
   * memutuskan bahwa itu bukan suntingan (docs/PLAN.md bagian 36 dan 38).
   */
  aiDoc: D;
  aiProof: AiProof | null;
  /** Alasan dokumen belum bisa disimpan (mis. teks kosong atau melewati batas), atau `null`. */
  blocker: (doc: D) => string | null;
  parseDoc: (value: unknown) => D | null;
}): MapEditSession<D> {
  const t = useT();
  const [history, dispatch] = useReducer(historyReducer<D>, { present: initial.doc, past: [], future: [], merge: null, mergeAt: 0 });
  const doc = history.present;
  const [status, setStatus] = useState<SaveStatus>("tersimpan");
  const [error, setError] = useState<string | null>(null);
  const [unsavedOnFinish, setUnsavedOnFinish] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<VersionItem[] | null>(null);
  const version = useRef(initial.version);
  const saved = useRef(initial.doc);
  const latest = useRef(initial.doc);
  /** Simpan yang sedang berjalan; simpan berikutnya dan "Selesai" menunggunya. */
  const inflight = useRef<Promise<boolean> | null>(null);
  /** Dokumen yang terakhir gagal disimpan; tidak dicoba ulang otomatis sampai ada perubahan baru. */
  const failed = useRef<D | null>(null);
  // Diisi saat efek aktivitas dipasang, bukan saat render.
  const lastActivity = useRef(0);
  const ticking = useRef(false);
  const [connectionLost, setConnectionLost] = useState(false);
  /** Perpanjangan kunci yang gagal beruntun karena jaringan. */
  const renewFailures = useRef(0);
  const stopped = useRef(false);
  const blockerRef = useRef(blocker);
  const aiJson = useMemo(() => JSON.stringify(aiDoc), [aiDoc]);
  const aiJsonRef = useRef(aiJson);
  const aiProofRef = useRef(aiProof);
  useEffect(() => {
    latest.current = doc;
    blockerRef.current = blocker;
    aiJsonRef.current = aiJson;
    aiProofRef.current = aiProof;
  });
  /** Bukti versi AI, hanya bila dokumen sama persis dengan versi AI; server tetap memeriksa sendiri. */
  const proofFor = useCallback(
    (value: D) => (JSON.stringify(value) === aiJsonRef.current ? (aiProofRef.current ?? undefined) : undefined),
    [],
  );

  const update = useCallback((change: (current: D) => D, merge?: string) => {
    dispatch({ type: "update", update: change, merge: merge ?? null, now: Date.now() });
  }, []);
  const apply = useCallback((next: D) => update(() => next), [update]);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);

  /** Menyimpan dokumen terbaru; `true` bila setelahnya semua perubahan tersimpan. */
  const saveNow = useCallback(async (): Promise<boolean> => {
    // Ditunggu dalam putaran, bukan sekali: bila beberapa pemanggil menunggu simpan yang sama, hanya satu yang mulai
    // simpan berikutnya (penetapan `inflight` di bawah terjadi tanpa jeda await), yang lain menunggu lagi.
    while (inflight.current) await inflight.current;
    const sending = latest.current;
    if (sending === saved.current) {
      if (!stopped.current) setStatus("tersimpan");
      return true;
    }
    if (stopped.current) return false;
    const blocked = blockerRef.current(sending);
    if (blocked) {
      setStatus("menunggu");
      setError(blocked);
      return false;
    }
    const run = (async () => {
      setStatus("menyimpan");
      try {
        const response = await callMap(recordingId, { aksi: "simpan", brainId, kind, doc: sending, versi: version.current, ai: proofFor(sending) });
        const body = response.ok ? await readJson(response, saveResponse) : null;
        if (!body) {
          if (response.status === 409 || response.status === 403) stopped.current = true;
          throw new Error(t(await errorOf(response, "Peta gagal disimpan. Coba lagi.")));
        }
        version.current = body.versi;
        saved.current = sending;
        failed.current = null;
        setError(null);
        setStatus(latest.current === sending ? "tersimpan" : "menunggu");
        return true;
      } catch (cause) {
        failed.current = sending;
        setStatus("galat");
        setError(cause instanceof Error ? cause.message : t("Peta gagal disimpan. Coba lagi."));
        return false;
      }
    })();
    inflight.current = run;
    try {
      return (await run) && latest.current === saved.current;
    } finally {
      if (inflight.current === run) inflight.current = null;
    }
  }, [recordingId, brainId, kind, t, proofFor]);

  // Simpan otomatis setelah jeda, sekali per perubahan; dokumen yang baru saja gagal tidak dicoba ulang otomatis.
  useEffect(() => {
    if (doc === saved.current || doc === failed.current || stopped.current) return;
    const timer = setTimeout(() => void saveNow(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [doc, saveNow]);

  // Perpanjang kunci selama ada aktivitas; lepas setelah 2 menit tanpa aktivitas (bila semua tersimpan) atau saat tab
  // ditutup.
  useEffect(() => {
    const where = { brainId, kind };
    const touch = () => {
      lastActivity.current = Date.now();
    };
    touch();
    const events = ["keydown", "pointerdown", "input"] as const;
    events.forEach((e) => window.addEventListener(e, touch, true));
    const tick = async () => {
      if (stopped.current) return;
      if (Date.now() - lastActivity.current > IDLE_MS && (await saveNow())) {
        stopped.current = true;
        await callMap(recordingId, { aksi: "lepas", ...where }).catch(() => null);
        setStatus("galat");
        setError(t("Penyunting ditutup karena 2 menit tanpa aktivitas, supaya orang lain bisa menyunting. Buka lagi untuk melanjutkan."));
        return;
      }
      // Masih aktif, atau ada perubahan yang belum tersimpan: kunci tetap dipegang. Penyunting yang sudah ditutup
      // (mis. "Selesai menyunting" selama simpan di atas) tidak memperpanjang lagi.
      if (stopped.current) return;
      const response = await callMap(recordingId, { aksi: "perpanjang", ...where });
      renewFailures.current = 0;
      setConnectionLost(false);
      if (stopped.current) return;
      if (!response.ok) {
        stopped.current = true;
        setStatus("galat");
        setError(t(await errorOf(response, "Kunci menyunting sudah lepas. Buka penyunting lagi.")));
      }
    };
    const timer = setInterval(() => {
      if (ticking.current) return;
      ticking.current = true;
      tick()
        .catch(() => {
          // Jaringan putus sesaat: dicoba lagi pada putaran berikutnya, sebelum kunci 2 menit habis. Dua kali beruntun
          // berarti kunci terancam lepas, jadi pengguna diberi tahu (temuan LOW release-gate bagian 35).
          renewFailures.current += 1;
          if (renewFailures.current >= 2) setConnectionLost(true);
        })
        .finally(() => {
          ticking.current = false;
        });
    }, RENEW_MS);
    const leave = () => {
      if (stopped.current) return;
      const pending = latest.current !== saved.current && !blockerRef.current(latest.current);
      const body = pending
        ? { aksi: "simpan", ...where, doc: latest.current, versi: version.current, lepas: true, ai: proofFor(latest.current) }
        : { aksi: "lepas", ...where };
      navigator.sendBeacon(`/api/recordings/${recordingId}/peta`, new Blob([JSON.stringify(body)], { type: "application/json" }));
    };
    window.addEventListener("pagehide", leave);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch, true));
      clearInterval(timer);
      window.removeEventListener("pagehide", leave);
    };
  }, [recordingId, brainId, kind, saveNow, t, proofFor]);

  // Urungkan dan ulangi lewat papan ketik, kecuali di kolom teks yang punya urungkan sendiri.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || isTextField(event.target)) return;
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
  }, [undo, redo]);

  const release = useCallback(async () => {
    // Ditandai berhenti sebelum melepas kunci, supaya putaran perpanjang yang jatuh saat "lepas" masih berjalan tidak
    // mengirim "perpanjang" sesudahnya (ditolak 409; ditemukan saat uji produksi bagian 38).
    const wasStopped = stopped.current;
    stopped.current = true;
    if (!wasStopped) await callMap(recordingId, { aksi: "lepas", brainId, kind }).catch(() => null);
    onClosed();
  }, [recordingId, brainId, kind, onClosed]);

  async function finish() {
    setFinishing(true);
    setUnsavedOnFinish(false);
    try {
      // Perubahan bisa masuk selama simpan berjalan, jadi dicoba sekali lagi sebelum menyerah.
      const done = (await saveNow()) || (await saveNow());
      if (!done) {
        setUnsavedOnFinish(true);
        return;
      }
      await release();
    } finally {
      setFinishing(false);
    }
  }

  async function discard() {
    if (inflight.current) await inflight.current.catch(() => false);
    await release();
  }

  async function toggleHistory() {
    setHistoryOpen((v) => !v);
    if (versions) return;
    const response = await callMap(recordingId, { aksi: "riwayat", brainId, kind }).catch(() => null);
    const body = response?.ok ? await readJson(response, historyResponse) : null;
    if (body) setVersions(body.versi);
  }

  async function restore(versionId: string) {
    const response = await callMap(recordingId, { aksi: "buka-versi", brainId, kind, versiId: versionId }).catch(() => null);
    const body = response?.ok ? await readJson(response, versionResponse) : null;
    const restored = body ? parseDoc(body.doc) : null;
    if (!restored) {
      setError(t("Versi ini gagal dibuka."));
      return;
    }
    apply(restored);
    setHistoryOpen(false);
  }

  return {
    doc,
    update,
    apply,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    status,
    error,
    connectionLost,
    unsavedOnFinish,
    finishing,
    finish,
    discard,
    historyOpen,
    toggleHistory,
    versions,
    restore,
  };
}

export function EditorFrame<D>({
  title,
  session,
  aiDoc,
  revertQuestion,
  children,
  tools,
}: {
  title: string;
  session: MapEditSession<D>;
  aiDoc: D;
  revertQuestion: string;
  children: ReactNode;
  /** Tombol tambahan di header (mis. pilihan Kanvas/Daftar). */
  tools?: ReactNode;
}) {
  const t = useT();
  const s = session;
  const [confirm, confirmDialog] = useConfirm();
  const statusText: Record<SaveStatus, string> = {
    tersimpan: t("Tersimpan"),
    menunggu: t("Belum tersimpan"),
    menyimpan: t("Menyimpan…"),
    galat: t("Tidak tersimpan"),
  };
  return (
    <div className="flex h-full flex-col">
      {confirmDialog}
      <header className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-4 py-3 sm:px-6">
        <h2 className="mr-auto text-lg font-bold text-nila-pekat">{title}</h2>
        {tools}
        <span role="status" className={cn("text-sm", s.status === "galat" ? "text-destructive" : "text-muted-foreground")}>
          {s.status === "menyimpan" && <Spinner className="mr-1 inline size-3.5" />}
          {statusText[s.status]}
        </span>
        <Button variant="ghost" size="icon" className="tap" onClick={s.undo} disabled={!s.canUndo} aria-label={t("Urungkan")}>
          <Undo2 aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" className="tap" onClick={s.redo} disabled={!s.canRedo} aria-label={t("Ulangi")}>
          <Redo2 aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="sm" className="tap gap-1.5" onClick={() => void s.toggleHistory()} aria-expanded={s.historyOpen}>
          <History aria-hidden="true" className="size-4" />
          {t("Riwayat")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="tap gap-1.5"
          onClick={async () => {
            if (await confirm(revertQuestion, { confirmLabel: t("Kembalikan ke versi AI") })) s.apply(aiDoc);
          }}
        >
          <RotateCcw aria-hidden="true" className="size-4" />
          {t("Kembalikan ke versi AI")}
        </Button>
        <Button size="sm" className="tap gap-1.5" onClick={() => void s.finish()} disabled={s.finishing}>
          {s.finishing ? <Spinner className="size-4" /> : <Check aria-hidden="true" className="size-4" />}
          {t("Selesai menyunting")}
        </Button>
      </header>

      {s.unsavedOnFinish && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-border bg-accent px-4 py-2 text-sm text-accent-foreground sm:px-6">
          <span className="mr-auto">
            {t("Perubahan terakhir belum tersimpan. Perbaiki masalahnya lalu klik Selesai menyunting lagi, atau tutup tanpa menyimpan.")}
          </span>
          <Button size="sm" variant="outline" className="tap" onClick={() => void s.discard()}>
            {t("Tutup tanpa menyimpan")}
          </Button>
        </div>
      )}

      {s.connectionLost && !s.error && (
        <p role="alert" className="border-b border-border bg-accent px-4 py-2 text-sm text-accent-foreground sm:px-6">
          {t("Koneksi bermasalah. Perubahan disimpan lagi setelah koneksi pulih; jangan tutup halaman ini dulu.")}
        </p>
      )}
      {s.error && (
        <p role="alert" className="border-b border-border bg-accent px-4 py-2 text-sm text-accent-foreground sm:px-6">
          {s.error}
        </p>
      )}

      {s.historyOpen && (
        <section aria-label={t("Riwayat suntingan")} className="border-b border-border bg-popover px-4 py-3 sm:px-6">
          {s.versions === null ? (
            <Spinner className="size-4" />
          ) : s.versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("Belum ada riwayat.")}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {s.versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {formatDateTime(v.savedAt, t)} {v.savedBy ? `— ${v.savedBy}` : ""}
                  </span>
                  <Button variant="outline" size="sm" className="tap" onClick={() => void s.restore(v.id)}>
                    {t("Pulihkan")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {children}
    </div>
  );
}
