"use client";

import { Check, History, Pencil, Redo2, RotateCcw, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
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
 */

const SAVE_DELAY_MS = 1500;
const RENEW_MS = 30_000;
const IDLE_MS = 2 * 60_000;

export type SaveStatus = "tersimpan" | "menunggu" | "menyimpan" | "galat";

export interface VersionItem {
  id: string;
  version: number;
  savedBy: string | null;
  savedAt: string;
}

export async function callMap(recordingId: string, body: Record<string, unknown>): Promise<Response> {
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

export function MapEditLauncher<D>({
  recordingId,
  brainId,
  kind,
  aiDoc,
  sourceHash,
  canTakeOver,
  title,
  children,
}: {
  recordingId: string;
  brainId: string;
  kind: MapKind;
  aiDoc: D;
  sourceHash: string;
  canTakeOver: boolean;
  title: string;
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
        const body = (await response.json().catch(() => null)) as { terkunci?: unknown } | null;
        setLockedBy(typeof body?.terkunci === "string" && body.terkunci ? body.terkunci : t("orang lain"));
        return;
      }
      if (!response.ok) throw new Error(t(await errorOf(response, "Penyunting gagal dibuka. Coba lagi.")));
      const body = (await response.json()) as { edit: { doc: D; version: number } };
      setSession({ doc: body.edit.doc, version: body.edit.version });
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

export interface MapEditSession<D> {
  doc: D;
  apply: (next: D) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  status: SaveStatus;
  error: string | null;
  setError: (message: string | null) => void;
  finish: () => Promise<void>;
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
}: {
  recordingId: string;
  brainId: string;
  kind: MapKind;
  initial: { doc: D; version: number };
  onClosed: () => void;
  /** Alasan dokumen belum bisa disimpan (mis. teks kosong), atau `null`. */
  blocker: (doc: D) => string | null;
}): MapEditSession<D> {
  const t = useT();
  const [doc, setDoc] = useState(initial.doc);
  const [past, setPast] = useState<D[]>([]);
  const [future, setFuture] = useState<D[]>([]);
  const [status, setStatus] = useState<SaveStatus>("tersimpan");
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<VersionItem[] | null>(null);
  const version = useRef(initial.version);
  const saved = useRef(initial.doc);
  const saving = useRef(false);
  const latest = useRef(initial.doc);
  // Diisi saat efek aktivitas dipasang, bukan saat render.
  const lastActivity = useRef(0);
  const stopped = useRef(false);
  const blockerRef = useRef(blocker);
  useEffect(() => {
    latest.current = doc;
    blockerRef.current = blocker;
  });
  const target = { brainId, kind };

  const apply = (next: D) => {
    if (next === doc) return;
    setPast((p) => [...p.slice(-99), doc]);
    setFuture([]);
    setDoc(next);
  };
  const undo = () => {
    const previous = past.at(-1);
    if (previous === undefined) return;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [doc, ...f]);
    setDoc(previous);
  };
  const redo = () => {
    const next = future[0];
    if (next === undefined) return;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, doc]);
    setDoc(next);
  };

  const save = useCallback(async () => {
    if (saving.current || stopped.current) return;
    const sending = latest.current;
    if (sending === saved.current) {
      setStatus("tersimpan");
      return;
    }
    const blocked = blockerRef.current(sending);
    if (blocked) {
      setStatus("menunggu");
      setError(blocked);
      return;
    }
    saving.current = true;
    setStatus("menyimpan");
    try {
      const response = await callMap(recordingId, { aksi: "simpan", brainId, kind, doc: sending, versi: version.current });
      if (!response.ok) {
        stopped.current = response.status === 409 || response.status === 403;
        throw new Error(t(await errorOf(response, "Peta gagal disimpan. Coba lagi.")));
      }
      version.current = ((await response.json()) as { versi: number }).versi;
      saved.current = sending;
      setError(null);
      setStatus(latest.current === saved.current ? "tersimpan" : "menunggu");
    } catch (cause) {
      setStatus("galat");
      setError(cause instanceof Error ? cause.message : t("Peta gagal disimpan. Coba lagi."));
    } finally {
      saving.current = false;
    }
  }, [recordingId, brainId, kind, t]);

  // Simpan otomatis setelah jeda.
  useEffect(() => {
    if (doc === saved.current || stopped.current) return;
    setStatus("menunggu");
    const timer = setTimeout(() => void save(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [doc, save, status]);

  // Perpanjang kunci selama ada aktivitas; lepas setelah 2 menit tanpa aktivitas atau saat tab ditutup.
  useEffect(() => {
    const where = { brainId, kind };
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
        await callMap(recordingId, { aksi: "lepas", ...where }).catch(() => null);
        setStatus("galat");
        setError(t("Penyunting ditutup karena 2 menit tanpa aktivitas, supaya orang lain bisa menyunting. Buka lagi untuk melanjutkan."));
        return;
      }
      const response = await callMap(recordingId, { aksi: "perpanjang", ...where }).catch(() => null);
      if (response && !response.ok) {
        stopped.current = true;
        setStatus("galat");
        setError(t(await errorOf(response, "Kunci menyunting sudah lepas. Buka penyunting lagi.")));
      }
    }, RENEW_MS);
    const leave = () => {
      if (stopped.current) return;
      const pending = latest.current !== saved.current && !blockerRef.current(latest.current);
      const body = pending
        ? { aksi: "simpan", ...where, doc: latest.current, versi: version.current, lepas: true }
        : { aksi: "lepas", ...where };
      navigator.sendBeacon(`/api/recordings/${recordingId}/peta`, new Blob([JSON.stringify(body)], { type: "application/json" }));
    };
    window.addEventListener("pagehide", leave);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch, true));
      clearInterval(timer);
      window.removeEventListener("pagehide", leave);
    };
  }, [recordingId, brainId, kind, save, t]);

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
    if (!stopped.current) await callMap(recordingId, { aksi: "lepas", ...target }).catch(() => null);
    stopped.current = true;
    onClosed();
  }

  async function toggleHistory() {
    setHistoryOpen((v) => !v);
    if (versions) return;
    const response = await callMap(recordingId, { aksi: "riwayat", ...target }).catch(() => null);
    if (response?.ok) setVersions(((await response.json()) as { versi: VersionItem[] }).versi);
  }

  async function restore(versionId: string) {
    const response = await callMap(recordingId, { aksi: "buka-versi", ...target, versiId: versionId }).catch(() => null);
    if (!response?.ok) {
      setError(t("Versi ini gagal dibuka."));
      return;
    }
    apply(((await response.json()) as { doc: D }).doc);
    setHistoryOpen(false);
  }

  return {
    doc,
    apply,
    undo,
    redo,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    status,
    error,
    setError,
    finish,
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
  const statusText: Record<SaveStatus, string> = {
    tersimpan: t("Tersimpan"),
    menunggu: t("Belum tersimpan"),
    menyimpan: t("Menyimpan…"),
    galat: t("Tidak tersimpan"),
  };
  return (
    <div className="flex h-full flex-col">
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
          onClick={() => {
            if (window.confirm(revertQuestion)) s.apply(aiDoc);
          }}
        >
          <RotateCcw aria-hidden="true" className="size-4" />
          {t("Kembalikan ke versi AI")}
        </Button>
        <Button size="sm" className="tap gap-1.5" onClick={() => void s.finish()}>
          <Check aria-hidden="true" className="size-4" />
          {t("Selesai menyunting")}
        </Button>
      </header>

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
