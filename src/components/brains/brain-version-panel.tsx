"use client";

import { RotateCcw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";


const POLL_MS = 4_000;
/** Lebih lama dari waktu terburuk satu langkah AI dengan percobaan ulang. */
const MAX_WAIT_MS = 35 * 60_000;

/**
 * Tombol dan status penyusunan summary rekaman versi sebuah brain (tahap 6 per brain). Hasilnya digambar halaman
 * oleh server setelah selesai.
 */
export function BrainVersionPanel({
  brainId,
  brainName,
  recordingId,
  hasSummary,
  job,
  canEdit = true,
  shared = false,
}: {
  brainId: string;
  brainName: string;
  recordingId: string;
  hasSummary: boolean;
  job: { status: "processing" | "done" | "failed"; error: string | null } | null;
  /** Pembaca Collective Brain hanya melihat hasilnya; tombol susun hanya untuk editor dan pemilik. */
  canEdit?: boolean;
  /** Collective Brain: disusun tanpa konteks pribadi siapa pun (aturan 7). */
  shared?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [requested, setRequested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const processing = requested || job?.status === "processing";
  const endpoint = `/api/brains/${brainId}/recordings/${recordingId}/summary`;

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
        const response = await fetch(endpoint, { cache: "no-store" }).catch(() => null);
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
  }, [processing, endpoint, router, t]);

  async function create() {
    setError(null);
    setRequested(true);
    const response = await fetch(endpoint, { method: "POST" }).catch(() => null);
    if (!response || (!response.ok && response.status !== 409)) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(t(body?.error ?? "Penyusunan tidak bisa dimulai. Coba lagi."));
      setRequested(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-5 py-5 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
      <div className="min-w-0 flex-1">
        <p className="font-bold text-nila-pekat">{t("Summary versi brain")}{" "}{brainName}</p>
        <p className="text-sm text-muted-foreground" role="status">
          {processing
            ? t("Sedang menyusun dari hasil olahan rekaman ini, tanpa memproses ulang audio. Biasanya satu sampai dua menit.")
            : hasSummary
              ? shared
                ? t("Versi bersama tim: menekankan topik brain ini, tanpa preferensi pribadi siapa pun.")
                : t("Menekankan bagian rekaman yang berkaitan dengan topik brain ini.")
              : canEdit
                ? t("Belum ada. Susun summary rekaman ini dengan penekanan sesuai topik brain ini.")
                : t("Belum ada. Editor atau pemilik brain ini bisa menyusunnya.")}
        </p>
        {job?.status === "failed" && !processing && (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {job.error ?? t("Summary versi brain gagal disusun.")}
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
        variant={hasSummary ? "outline" : "default"}
        className="h-10 w-fit shrink-0 gap-2 px-4"
        onClick={() => void create()}
        disabled={processing}
      >
        {processing ? <Spinner /> : hasSummary ? <RotateCcw className="size-4" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
        {processing ? t("Menyusun…") : hasSummary ? t("Susun ulang") : t("Susun versi untuk brain ini")}
      </Button>
      )}
    </div>
  );
}
