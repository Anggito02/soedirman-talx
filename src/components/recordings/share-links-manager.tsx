"use client";

import { Check, Copy, Share2 } from "lucide-react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import type { Translate } from "@/lib/i18n/locales";
import { formatDateTime } from "@/lib/recordings/format";
import { shareLinkListSchema, shareTokenSchema, shareUrl, type ShareLinkItem } from "@/lib/share/api";
import type { ShareOption } from "@/lib/share/options";
import { bodyOf, CreateLinkButton, errorOf, ShareDialogProvider } from "./share-dialog";

/** Jam yang diperbarui setiap menit, untuk sisa waktu link. */
function subscribeMinute(onChange: () => void): () => void {
  const timer = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(timer);
}
const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000;
const subscribeNever = () => () => {};

/** "35 menit lagi", "5 jam lagi", atau "3 hari lagi". */
function remaining(expiresAt: string, now: number, t: Translate): string {
  const minutes = Math.max(1, Math.round((new Date(expiresAt).getTime() - now) / 60_000));
  if (minutes < 60) return t("{n} menit lagi", { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 48) return t("{n} jam lagi", { n: hours });
  return t("{n} hari lagi", { n: Math.round(hours / 24) });
}

async function fetchLinks(recordingId: string): Promise<ShareLinkItem[] | null> {
  const response = await fetch(`/api/recordings/${recordingId}/shares`, { cache: "no-store" }).catch(() => null);
  if (!response?.ok) return null;
  const list = shareLinkListSchema.safeParse(await bodyOf(response));
  return list.success ? list.data : null;
}

/** Galat mengambil alamat link dari server; pesannya bahasa Indonesia dan diterjemahkan saat ditampilkan. */
class LinkUrlError extends Error {}

/** Alamat publik sebuah link yang sudah ada; tokennya diambil dari server hanya saat diminta (bagian 31). */
async function fetchUrl(id: string): Promise<string> {
  const response = await fetch(`/api/shares/${id}`, { cache: "no-store" }).catch(() => null);
  if (!response?.ok) throw new LinkUrlError((await errorOf(response)) ?? "Link tidak bisa disalin. Coba lagi.");
  const parsed = shareTokenSchema.safeParse(await bodyOf(response));
  if (!parsed.success) throw new LinkUrlError("Link tidak bisa disalin. Coba lagi.");
  return shareUrl(window.location.origin, parsed.data.token);
}

/**
 * Halaman Kelola Link (docs/PLAN.md bagian 31): daftar link aktif sebuah rekaman, dengan salin lagi, bagikan, dan cabut.
 * "Buat link" membuka modal Bagikan yang sama dengan di halaman rekaman.
 */
export function ShareLinksManager({
  recordingId,
  options,
  initial,
}: {
  recordingId: string;
  options: ShareOption[];
  initial: ShareLinkItem[];
}) {
  const t = useT();
  const [links, setLinks] = useState<ShareLinkItem[]>(initial);
  // Waktu dan lembar bagikan HP hanya diketahui di browser: saat dirender di server keduanya kosong, supaya hasil
  // server sama dengan render pertama di browser (zona waktu server bisa berbeda dengan pengguna).
  const now = useSyncExternalStore(subscribeMinute, currentMinute, () => null);
  const canShare = useSyncExternalStore(subscribeNever, () => typeof navigator.share === "function", () => false);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Alamat yang sudah diambil, supaya "Bagikan" berikutnya langsung membuka lembar bagikan di HP.
  const [urls, setUrls] = useState<Record<string, string>>({});
  // Link yang ditampilkan di kotak karena browser tidak mengizinkan salin otomatis.
  const [revealed, setRevealed] = useState<string | null>(null);

  const load = useCallback(() => {
    void fetchLinks(recordingId).then((list) => list && setLinks(list));
  }, [recordingId]);

  async function urlOf(id: string): Promise<string> {
    const known = urls[id];
    if (known) return known;
    const url = await fetchUrl(id);
    setUrls((all) => ({ ...all, [id]: url }));
    return url;
  }

  async function copy(id: string) {
    setError(null);
    setCopied(null);
    setRevealed(null);
    setBusy(id);
    const pending = urlOf(id);
    // Galatnya ditangani di bawah; ini hanya mencegah peringatan janji yang tidak ditangkap.
    pending.catch(() => undefined);
    try {
      if (typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function") {
        // Safari hanya mengizinkan salin bila isinya diberikan sebagai janji di dalam klik yang sama.
        const blob = pending.then((url) => new Blob([url], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      } else {
        await navigator.clipboard.writeText(await pending);
      }
      setCopied(id);
    } catch {
      // Server menolak, atau browser tidak mengizinkan clipboard. Untuk yang kedua, link ditampilkan untuk disalin manual.
      const url = await pending.catch((cause: unknown) => {
        setError(t(cause instanceof LinkUrlError ? cause.message : "Link tidak bisa disalin. Coba lagi."));
        return null;
      });
      if (url) {
        setRevealed(id);
        setError(t("Link tidak bisa disalin otomatis. Salin dari kotak di daftar."));
      }
    } finally {
      setBusy(null);
    }
  }

  async function share(id: string) {
    setError(null);
    const known = urls[id];
    try {
      if (known) {
        await navigator.share({ url: known });
        return;
      }
      setBusy(id);
      const url = await urlOf(id);
      setBusy(null);
      await navigator.share({ url });
    } catch (cause) {
      setBusy(null);
      // Browser menolak karena menunggu server terlalu lama; alamatnya sudah tersimpan untuk tekanan berikutnya.
      if (cause instanceof DOMException && cause.name === "NotAllowedError") setError(t("Tekan Bagikan sekali lagi."));
      else if (!(cause instanceof DOMException && cause.name === "AbortError")) {
        setError(t(cause instanceof LinkUrlError ? cause.message : "Link tidak bisa disalin. Coba lagi."));
      }
    }
  }

  async function revoke(id: string) {
    if (!window.confirm(t("Cabut link ini? Penerima tidak bisa membukanya lagi."))) return;
    setBusy(id);
    setError(null);
    const response = await fetch(`/api/shares/${id}`, { method: "DELETE" }).catch(() => null);
    setBusy(null);
    if (!response?.ok) {
      setError(t((await errorOf(response)) ?? "Link gagal dicabut. Coba lagi."));
      return;
    }
    setLinks((all) => all.filter((l) => l.id !== id));
  }

  return (
    <ShareDialogProvider recordingId={recordingId} options={options} onCreated={load}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("Penerima bisa membaca summary dan peta pikiran tanpa login, sampai masa berlakunya habis. Transkrip dan audio tidak ikut.")}</p>
          <CreateLinkButton />
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {links.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border px-5 py-8 text-center text-muted-foreground">
            {t("Belum ada link aktif untuk rekaman ini.")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {links.map((link) => (
              <li
                key={link.id}
                className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-nila-pekat">
                    {link.brainName ?? t("Summary dasar")}
                    {link.anonymized && <span className="font-normal text-muted-foreground">, {t("nama disamarkan")}</span>}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {now === null
                      ? "…"
                      : t("Berlaku sampai {waktu} ({sisa})", {
                          waktu: formatDateTime(link.expiresAt, t),
                          sisa: remaining(link.expiresAt, now, t),
                        })}
                    , {t("dibuka {n} kali", { n: link.viewCount })}
                  </p>
                  {!link.mine && (
                    <p className="mt-1 text-muted-foreground">
                      {link.creatorName ? t("Dibuat oleh {nama}", { nama: link.creatorName }) : t("Dibuat anggota lain")}
                    </p>
                  )}
                  {!link.copyable && (
                    <p className="mt-1 text-muted-foreground">{t("Tidak bisa disalin lagi; buat link baru bila perlu.")}</p>
                  )}
                  {revealed === link.id && urls[link.id] && (
                    <input
                      readOnly
                      autoFocus
                      value={urls[link.id]}
                      aria-label={t("Link berbagi")}
                      onFocus={(e) => e.currentTarget.select()}
                      className="mt-3 h-11 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm"
                    />
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {link.copyable && (
                    <Button variant="outline" className="h-11 gap-2 px-4 sm:h-10" onClick={() => void copy(link.id)} disabled={busy === link.id}>
                      {busy === link.id ? (
                        <Spinner />
                      ) : copied === link.id ? (
                        <Check aria-hidden="true" className="size-4" />
                      ) : (
                        <Copy aria-hidden="true" className="size-4" />
                      )}
                      {copied === link.id ? t("Tersalin") : t("Salin link")}
                    </Button>
                  )}
                  {link.copyable && canShare && (
                    <Button variant="outline" className="h-11 gap-2 px-4 sm:h-10" onClick={() => void share(link.id)} disabled={busy === link.id}>
                      <Share2 aria-hidden="true" className="size-4" />
                      {t("Bagikan…")}
                    </Button>
                  )}
                  <Button variant="destructive" className="h-11 gap-2 px-4 sm:h-10" onClick={() => void revoke(link.id)} disabled={busy === link.id}>
                    {t("Cabut")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ShareDialogProvider>
  );
}
