"use client";

import { RotateCcw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { BrainSummaryInfo } from "@/lib/brains/queries";
import { useT } from "@/lib/i18n/client";


const POLL_MS = 4_000;
/** Batas pemantauan; lebih lama dari waktu terburuk penyusunan (sekitar 31 menit) tidak ada gunanya ditunggu. */
const MAX_WAIT_MS = 35 * 60_000;

/** Tombol dan status penyusunan summary gabungan brain; hasilnya digambar di halaman oleh server. */
export function BrainSummaryPanel({
  brainId,
  summary,
  readyCount,
  canEdit = true,
}: {
  brainId: string;
  summary: BrainSummaryInfo | null;
  /** Rekaman di brain ini yang sudah selesai diproses dan bisa dirangkum. */
  readyCount: number;
  /** Pembaca Collective Brain melihat statusnya, tetapi tidak menyusun. */
  canEdit?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [requested, setRequested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const processing = requested || summary?.status === "processing";

  // Pantau sampai selesai atau gagal, lalu muat ulang data halaman.
  useEffect(() => {
    if (!processing) return;
    let stopped = false;
    let inFlight = false;
    const startedAt = Date.now();
    const finish = () => {
      stopped = true;
      clearInterval(timer);
      setRequested(false);
      router.refresh();
    };
    const timer = setInterval(async () => {
      if (inFlight || stopped) return;
      if (Date.now() - startedAt > MAX_WAIT_MS) {
        setError(t("Penyusunan terlalu lama. Muat ulang halaman, lalu coba lagi bila belum selesai."));
        finish();
        return;
      }
      inFlight = true;
      try {
        const response = await fetch(`/api/brains/${brainId}/summary`, { cache: "no-store" }).catch(() => null);
        if (stopped || !response?.ok) return;
        const body = (await response.json().catch(() => null)) as { status?: string } | null;
        if (body && body.status !== "processing") finish();
      } finally {
        inFlight = false;
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [processing, brainId, router, t]);

  async function create() {
    setError(null);
    setRequested(true);
    const response = await fetch(`/api/brains/${brainId}/summary`, { method: "POST" }).catch(() => null);
    if (!response || (!response.ok && response.status !== 409)) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(t(body?.error ?? "Ringkasan brain tidak bisa dimulai. Coba lagi."));
      setRequested(false);
    }
  }

  const done = summary?.status === "done";
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-5 py-5 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
      <div className="min-w-0 flex-1">
        <h2 className="font-bold text-nila-pekat">{t("Ringkasan brain")}</h2>
        <p className="text-sm text-muted-foreground" role="status">
          {processing
            ? t("Sedang menyusun ringkasan dan peta gabungan. Biasanya selesai dalam satu sampai dua menit.")
            : readyCount === 0
              ? t("Ringkasan bisa disusun setelah ada rekaman yang selesai diproses di brain ini.")
              : t("Menggabungkan {v0} rekaman menjadi satu ringkasan dan satu peta.", { v0: readyCount })}
        </p>
        {summary?.outdated && !processing && (
          <p className="mt-1 text-sm text-accent-foreground">
            {t("Rekaman di brain ini sudah berubah sejak ringkasan disusun. Susun ulang supaya sesuai.")}</p>
        )}
        {summary?.status === "failed" && !processing && (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {summary.error ?? t("Ringkasan gagal disusun.")}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      {canEdit && (
      <Button
        variant={done && !summary?.outdated ? "outline" : "default"}
        className="h-10 w-fit shrink-0 gap-2 px-4"
        onClick={create}
        disabled={processing || readyCount === 0}
      >
        {processing ? (
          <Spinner />
        ) : done ? (
          <RotateCcw className="size-4" aria-hidden="true" />
        ) : (
          <Sparkles className="size-4" aria-hidden="true" />
        )}
        {processing ? t("Menyusun…") : done ? t("Susun ulang") : t("Susun ringkasan brain")}
      </Button>
      )}
    </div>
  );
}
