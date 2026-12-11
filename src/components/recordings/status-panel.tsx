"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { WORKING_STATUSES, type RecordingStatus } from "@/lib/recordings/status";
import { useT } from "@/lib/i18n/client";
import { progressText } from "@/lib/recordings/progress";


const WORKING: readonly RecordingStatus[] = WORKING_STATUSES;

/**
 * Kemajuan pemrosesan. Selama rekaman diproses, status dibaca ulang tiap 5 detik dan halaman disegarkan
 * begitu ada perubahan, sehingga ringkasan muncul tanpa memuat ulang manual.
 */
export function StatusPanel({
  recordingId,
  status,
  progress,
  error,
}: {
  recordingId: string;
  status: RecordingStatus;
  progress: string | null;
  error: string | null;
}) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Masih "diproses" tetapi tidak berubah lebih dari 45 menit (docs/PLAN.md bagian 26).
  const [stale, setStale] = useState(false);
  const lastSeen = useRef(`${status}|${progress}`);

  useEffect(() => {
    if (!WORKING.includes(status)) return;
    let stopped = false;
    const poll = async () => {
      if (stopped || document.visibilityState === "hidden") return;
      try {
        const response = await fetch(`/api/recordings/${recordingId}`, { cache: "no-store" });
        if (!response.ok) return;
        const now = (await response.json()) as { status: string; progress: string | null; stale?: boolean };
        setStale(now.stale === true);
        const seen = `${now.status}|${now.progress}`;
        if (seen !== lastSeen.current) {
          lastSeen.current = seen;
          router.refresh();
        }
      } catch {
        // Coba lagi pada putaran berikutnya.
      }
    };
    // Diperiksa langsung saat halaman dibuka, supaya rekaman yang macet segera terlihat.
    void poll();
    const timer = setInterval(poll, 5_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [recordingId, status, router]);

  async function act(path: "retry" | "finish") {
    setBusy(true);
    setActionError(null);
    try {
      const response = await fetch(`/api/recordings/${recordingId}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(t(body?.error ?? "Permintaan gagal."));
      }
      router.refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Permintaan gagal.");
    } finally {
      setBusy(false);
    }
  }

  // "Transkrip siap" ditangani panel "Buat summary" di tempat summary nanti tampil (docs/PLAN.md bagian 29).
  if (status === "done" || status === "transcribed") return null;

  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-6 py-6 sm:flex-row sm:items-center sm:justify-between"
    >
      {WORKING.includes(status) && (
        <div className="flex items-center gap-4">
          <Spinner className="size-6 text-nila" />
          <div>
            <p className="font-bold text-nila-pekat">{progress ? progressText(progress, t) : t("Sedang diproses")}</p>
            <p className="text-sm text-muted-foreground">
              {stale
                ? t("Pemrosesan tidak bergerak lebih dari 45 menit dan kemungkinan berhenti. Proses ulang melanjutkan dari tahap terakhir yang tersimpan.")
                : t("Biasanya beberapa menit untuk rekaman satu jam. Halaman ini diperbarui sendiri; boleh ditinggal.")}
            </p>
          </div>
        </div>
      )}
      {WORKING.includes(status) && stale && (
        <Button className="h-11 shrink-0 gap-2 px-5" onClick={() => act("retry")} disabled={busy}>
          {busy && <Spinner />}
          {t("Proses ulang")}
        </Button>
      )}
      {status === "failed" && (
        <>
          <div>
            <p className="font-bold text-destructive">{error ?? t("Pemrosesan gagal.")}</p>
            <p className="text-sm text-muted-foreground">{t("Tahap yang sudah selesai disimpan, jadi mengulang tidak memulai dari nol.")}</p>
          </div>
          <Button className="h-11 shrink-0 gap-2 px-5" onClick={() => act("retry")} disabled={busy}>
            {busy && <Spinner />}
            {t("Proses ulang")}</Button>
        </>
      )}
      {status === "uploading" && (
        <>
          <div>
            <p className="font-bold text-nila-pekat">{t("Upload belum ditandai selesai")}</p>
            <p className="text-sm text-muted-foreground">
              {t("Bila semua bagian rekaman sudah ter-upload, proses sekarang. Bila belum, buka halaman Rekam di perangkat yang dipakai merekam untuk mengupload sisanya.")}</p>
          </div>
          <Button className="h-11 shrink-0 gap-2 px-5" onClick={() => act("finish")} disabled={busy}>
            {busy && <Spinner />}
            {t("Proses sekarang")}</Button>
        </>
      )}
      {actionError && (
        <p role="alert" className="text-sm font-medium text-destructive sm:basis-full">
          {actionError}
        </p>
      )}
    </section>
  );
}
