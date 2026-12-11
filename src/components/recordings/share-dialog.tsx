"use client";

import { Check, Copy, Link2, Share2, X } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import type { Translate } from "@/lib/i18n/locales";
import { formatDateTime } from "@/lib/recordings/format";
import { apiErrorSchema, createdShareLinkSchema, shareUrl } from "@/lib/share/api";
import { DEFAULT_SHARE_DURATION, SHARE_DURATION_KEYS, type ShareDuration } from "@/lib/share/durations";
import type { ShareOption } from "@/lib/share/options";
import { cn } from "@/lib/utils";

/**
 * Modal Bagikan (docs/PLAN.md bagian 28): membuat link view only berbatas waktu berisi salinan summary dan peta
 * pikiran. Satu modal per halaman; tombol di header, ikon di summary dan peta, serta tombol "Buat link" di halaman
 * Kelola Link (bagian 31) memanggil pembuka yang sama.
 */

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-[15px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60";

export function durationLabel(key: ShareDuration, t: Translate): string {
  switch (key) {
    case "1h":
      return t("1 jam");
    case "6h":
      return t("6 jam");
    case "24h":
      return t("24 jam");
    case "3d":
      return t("3 hari");
    case "7d":
      return t("7 hari");
    case "30d":
      return t("30 hari");
  }
}

/** Badan JSON respons, atau `null` bila tidak ada atau bukan JSON. */
export async function bodyOf(response: Response | null): Promise<unknown> {
  return response ? response.json().catch(() => null) : null;
}

export async function errorOf(response: Response | null): Promise<string | null> {
  const body = apiErrorSchema.safeParse(await bodyOf(response));
  return body.success ? body.data.error : null;
}

interface ShareDialogContext {
  /** Membuka modal; `brainId` memilih versi lebih dulu bila versi itu boleh dibagikan. */
  open: (brainId?: string | null) => void;
  /** Jumlah link aktif yang terlihat, untuk tombol Kelola Link. Bertambah setiap link dibuat di modal. */
  count: number;
  recordingId: string;
}

const Context = createContext<ShareDialogContext | null>(null);

function useShareDialog(): ShareDialogContext {
  const value = useContext(Context);
  if (!value) throw new Error("ShareDialogProvider tidak ada");
  return value;
}

export function ShareDialogProvider({
  recordingId,
  options,
  initialCount = 0,
  onCreated,
  children,
}: {
  recordingId: string;
  options: ShareOption[];
  initialCount?: number;
  onCreated?: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [brainId, setBrainId] = useState<string | null>(options[0]?.brainId ?? null);
  const [duration, setDuration] = useState<ShareDuration>(DEFAULT_SHARE_DURATION);
  /** Tekanan terakhir dimulai di latar modal (bukan di dalam kotak). */
  const downOnBackdrop = useRef(false);
  const [anonymize, setAnonymize] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [count, setCount] = useState(initialCount);

  const open = useCallback(
    (preferred?: string | null) => {
      setCreated(null);
      setError(null);
      setCopied(false);
      if (preferred !== undefined && options.some((o) => o.brainId === preferred)) setBrainId(preferred);
      dialog.current?.showModal();
    },
    [options],
  );

  const close = () => dialog.current?.close();

  async function create() {
    setBusy(true);
    setError(null);
    setCopied(false);
    const response = await fetch(`/api/recordings/${recordingId}/shares`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ brainId, duration, anonymize }),
    }).catch(() => null);
    setBusy(false);
    if (!response?.ok) {
      setError(t((await errorOf(response)) ?? "Link gagal dibuat. Coba lagi."));
      return;
    }
    const parsed = createdShareLinkSchema.safeParse(await bodyOf(response));
    // Link mungkin sudah terbentuk walau responsnya rusak; daftar di halaman Kelola Link tetap memuatnya.
    onCreated?.();
    if (!parsed.success) {
      setError(t("Link gagal dibuat. Coba lagi."));
      return;
    }
    setCount((n) => n + 1);
    setCreated({ url: shareUrl(window.location.origin, parsed.data.token), expiresAt: parsed.data.expiresAt });
  }

  async function copy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
    } catch {
      setError(t("Link tidak bisa disalin otomatis. Salin dari kotak di atas."));
    }
  }

  async function share() {
    if (!created) return;
    try {
      await navigator.share({ url: created.url });
    } catch {
      // Dibatalkan pengguna; tidak perlu pesan.
    }
  }

  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const value = useMemo(() => ({ open, count, recordingId }), [open, count, recordingId]);

  return (
    <Context.Provider value={value}>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="bagikan-judul"
        // Klik di luar kotak (di latar) menutup modal, tetapi hanya bila tekanan juga dimulai di latar: menyeret teks dari
        // dalam kotak ke luar tidak menutupnya.
        onPointerDown={(e) => {
          downOnBackdrop.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && downOnBackdrop.current) close();
          downOnBackdrop.current = false;
        }}
        className={cn(
          "m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl border border-border bg-popover p-0 text-popover-foreground shadow-xl",
          "backdrop:bg-black/50 sm:m-auto sm:max-w-lg sm:rounded-2xl",
        )}
      >
        <div className="flex flex-col gap-5 px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id="bagikan-judul" className="text-xl font-bold text-nila-pekat">
              {t("Bagikan summary")}</h2>
            <Button variant="ghost" size="icon-lg" className="-mt-1 -mr-2 size-11 sm:size-9" onClick={close} aria-label={t("Tutup")}>
              <X aria-hidden="true" className="size-5" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            {t("Penerima bisa membaca summary dan peta pikiran tanpa login, sampai masa berlakunya habis. Transkrip dan audio tidak ikut. Isinya salinan saat ini; perubahan berikutnya tidak ikut.")}</p>

          <div className="grid gap-4 sm:grid-cols-2">
            {options.length > 1 && (
              <div className="flex flex-col gap-2">
                <label htmlFor="share-versi" className="text-sm font-medium">
                  {t("Versi summary")}</label>
                <select
                  id="share-versi"
                  className={selectClass}
                  value={brainId ?? ""}
                  disabled={busy}
                  onChange={(e) => setBrainId(e.target.value || null)}
                >
                  {options.map((o) => (
                    <option key={o.brainId ?? "dasar"} value={o.brainId ?? ""}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <label htmlFor="share-durasi" className="text-sm font-medium">
                {t("Berlaku selama")}</label>
              <select
                id="share-durasi"
                className={selectClass}
                value={duration}
                disabled={busy}
                onChange={(e) => {
                  const key = SHARE_DURATION_KEYS.find((k) => k === e.target.value);
                  if (key) setDuration(key);
                }}
              >
                {SHARE_DURATION_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {durationLabel(key, t)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex min-h-11 items-center gap-2 text-[15px] sm:min-h-0">
            <input
              type="checkbox"
              checked={anonymize}
              disabled={busy}
              onChange={(e) => setAnonymize(e.target.checked)}
              className="size-4 accent-[var(--nila)]"
            />
            {t("Samarkan nama pembicara (diganti Pembicara 1, 2, …)")}</label>
          {/* Suntingan peta selalu tampil versi terbarunya (docs/PLAN.md bagian 35). */}
          <p className="-mt-3 text-sm text-muted-foreground">
            {anonymize
              ? t("Mind map dan peta konsep yang kamu sunting ikut tampil versi terbarunya. Nama pembicara di suntingan disamarkan, tetapi nama lain yang kamu ketik sendiri tidak.")
              : t("Mind map dan peta konsep yang kamu sunting ikut tampil versi terbarunya, juga setelah link dibuat.")}
          </p>

          <Button className="h-11 w-fit gap-2 px-5" onClick={create} disabled={busy}>
            {busy ? <Spinner /> : <Link2 aria-hidden="true" className="size-4" />}
            {t("Buat link")}
          </Button>

          {created && (
            <div className="flex flex-col gap-3 rounded-xl border border-daun/40 bg-background px-4 py-4">
              <p className="text-sm font-medium">
                {t("Link siap dibagikan, berlaku sampai {waktu}. Link ini bisa disalin lagi dari Kelola Link.", {
                  waktu: formatDateTime(created.expiresAt, t),
                })}
              </p>
              <input
                readOnly
                value={created.url}
                aria-label={t("Link berbagi")}
                onFocus={(e) => e.currentTarget.select()}
                className="h-11 w-full rounded-lg border border-input bg-card px-3 font-mono text-sm"
              />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="h-11 gap-2 px-4" onClick={copy}>
                  {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
                  {copied ? t("Tersalin") : t("Salin link")}
                </Button>
                {canShare && (
                  <Button variant="outline" className="h-11 gap-2 px-4" onClick={share}>
                    <Share2 aria-hidden="true" className="size-4" />
                    {t("Bagikan…")}
                  </Button>
                )}
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </dialog>
    </Context.Provider>
  );
}

/** Tombol "Bagikan" di header halaman rekaman. */
export function ShareButton() {
  const t = useT();
  const { open } = useShareDialog();
  return (
    <Button className="h-11 gap-2 px-4 text-sm sm:h-10" onClick={() => open()} aria-haspopup="dialog">
      <Share2 aria-hidden="true" className="size-4" />
      {t("Bagikan")}
    </Button>
  );
}

/** Ikon share di judul summary dan peta (jalan pintas ke modal yang sama). */
export function ShareIconButton({ brainId, tone = "default" }: { brainId: string | null; tone?: "default" | "onDark" }) {
  const t = useT();
  const { open } = useShareDialog();
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      className={cn("size-11 sm:size-9", tone === "onDark" && "text-white hover:bg-white/15 hover:text-white")}
      onClick={() => open(brainId)}
      aria-haspopup="dialog"
      aria-label={t("Bagikan summary")}
      title={t("Bagikan summary")}
    >
      <Share2 aria-hidden="true" className="size-4.5" />
    </Button>
  );
}

/** Tombol "Kelola Link" di header, menuju halaman daftar link berbagi rekaman ini (bagian 31). */
export function ManageLinksButton() {
  const t = useT();
  const { count, recordingId } = useShareDialog();
  return (
    <Link
      href={`/rekaman/${recordingId}/link`}
      className="tap inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium hover:bg-muted sm:h-10"
    >
      <Link2 aria-hidden="true" className="size-4" />
      {t("Kelola Link")}
      {count > 0 && (
        <>
          <span aria-hidden="true" className="rounded-full bg-secondary px-1.5 text-xs font-semibold text-nila-pekat">
            {count}
          </span>
          <span className="sr-only">{t("{n} link aktif", { n: count })}</span>
        </>
      )}
    </Link>
  );
}

/** Tombol "Buat link" di halaman Kelola Link. */
export function CreateLinkButton() {
  const t = useT();
  const { open } = useShareDialog();
  return (
    <Button className="h-11 w-fit gap-2 px-5" onClick={() => open()} aria-haspopup="dialog">
      <Link2 aria-hidden="true" className="size-4" />
      {t("Buat link")}
    </Button>
  );
}
