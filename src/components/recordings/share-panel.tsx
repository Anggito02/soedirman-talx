"use client";

import { Check, Copy, Link2, Share2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import type { Translate } from "@/lib/i18n/locales";
import { formatDateTime } from "@/lib/recordings/format";
import { DEFAULT_SHARE_DURATION, SHARE_DURATION_KEYS, type ShareDuration } from "@/lib/share/durations";
import { apiErrorSchema, createdShareLinkSchema, shareLinkListSchema, type ShareLinkItem } from "@/lib/share/api";

/** Versi summary yang boleh dibagikan pengguna: `null` = summary dasar (pemilik rekaman), selain itu Collective Brain. */
export interface ShareOption {
  brainId: string | null;
  label: string;
}

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-[15px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60";

function durationLabel(key: ShareDuration, t: Translate): string {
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
async function bodyOf(response: Response | null): Promise<unknown> {
  return response ? response.json().catch(() => null) : null;
}

async function errorOf(response: Response | null): Promise<string | null> {
  const body = apiErrorSchema.safeParse(await bodyOf(response));
  return body.success ? body.data.error : null;
}

async function fetchLinks(recordingId: string): Promise<ShareLinkItem[] | null> {
  const response = await fetch(`/api/recordings/${recordingId}/shares`, { cache: "no-store" }).catch(() => null);
  if (!response?.ok) return null;
  const list = shareLinkListSchema.safeParse(await bodyOf(response));
  return list.success ? list.data : null;
}

/**
 * Link berbagi publik (docs/PLAN.md bagian 27): membuat link view only berbatas waktu berisi salinan summary dan peta
 * pikiran, lalu mengelola link yang masih aktif (jumlah dibuka, cabut). Token hanya tampil sekali, tepat setelah dibuat.
 */
export function SharePanel({ recordingId, options }: { recordingId: string; options: ShareOption[] }) {
  const t = useT();
  const [brainId, setBrainId] = useState<string | null>(options[0]?.brainId ?? null);
  const [duration, setDuration] = useState<ShareDuration>(DEFAULT_SHARE_DURATION);
  const [anonymize, setAnonymize] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [links, setLinks] = useState<ShareLinkItem[] | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(() => {
    void fetchLinks(recordingId).then((list) => list && setLinks(list));
  }, [recordingId]);

  useEffect(() => {
    // Daftar link aktif dimuat setelah halaman tampil; tidak memperlambat halaman rekaman.
    void fetchLinks(recordingId).then((list) => list && setLinks(list));
  }, [recordingId]);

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
    if (!parsed.success) {
      setError(t("Link gagal dibuat. Coba lagi."));
      load();
      return;
    }
    const link = parsed.data;
    setCreated({ id: link.id, url: `${window.location.origin}/bagikan/${link.token}`, expiresAt: link.expiresAt });
    load();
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

  async function revoke(id: string) {
    setRevoking(id);
    setError(null);
    const response = await fetch(`/api/shares/${id}`, { method: "DELETE" }).catch(() => null);
    setRevoking(null);
    if (!response?.ok) {
      setError(t((await errorOf(response)) ?? "Link gagal dicabut. Coba lagi."));
      return;
    }
    if (created?.id === id) setCreated(null);
    load();
  }

  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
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
            onChange={(e) => setDuration(e.target.value as ShareDuration)}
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

      <Button className="h-11 w-fit gap-2 px-5" onClick={create} disabled={busy}>
        {busy ? <Spinner /> : <Link2 aria-hidden="true" className="size-4" />}
        {t("Buat link")}
      </Button>

      {created && (
        <div className="flex flex-col gap-3 rounded-xl border border-daun/40 bg-background px-4 py-4">
          <p className="text-sm font-medium">
            {t("Link siap dibagikan, berlaku sampai {waktu}. Simpan sekarang: link ini hanya ditampilkan sekali.", {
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

      {links && links.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-bold text-nila-pekat">{t("Link aktif")}</h3>
          <ul className="flex flex-col divide-y divide-border border-y border-border">
            {links.map((link) => (
              <li key={link.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <p className="font-medium">
                    {link.brainName ?? t("Summary dasar")}
                    {link.anonymized && <span className="text-muted-foreground">, {t("nama disamarkan")}</span>}
                    {!link.mine && <span className="text-muted-foreground">, {t("dibuat anggota lain")}</span>}
                  </p>
                  <p className="text-muted-foreground">
                    {t("Berlaku sampai {waktu}", { waktu: formatDateTime(link.expiresAt, t) })},{" "}
                    {t("dibuka {n} kali", { n: link.viewCount })}
                  </p>
                </div>
                <Button
                  variant="destructive"
                  className="h-10 shrink-0 gap-2 px-4"
                  onClick={() => void revoke(link.id)}
                  disabled={revoking === link.id}
                >
                  {revoking === link.id && <Spinner />}
                  {t("Cabut")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
