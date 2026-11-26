"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import type { FormatSessionType } from "@/lib/pipeline/prompts";

const LABEL: Record<FormatSessionType, string> = {
  learning: "Tambahkan uji pemahaman",
  interview: "Tambahkan tema dan kutipan",
  meeting: "Tambahkan pembagian tugas",
};

/** Untuk bagian khusus lama: disusun ulang supaya mind map memakai bentuk jenis sesinya (docs/PLAN.md bagian 33). */
const UPGRADE_LABEL: Record<FormatSessionType, string> = {
  learning: "Perbarui mind map: konsep dan contoh",
  interview: "Perbarui mind map: tema, kode, dan kutipan",
  meeting: "Perbarui mind map: isu, usulan, dan keputusan",
};

/**
 * Untuk rekaman yang diproses sebelum ada bagian khusus per jenis sesi (docs/PLAN.md bagian 23): pemilik
 * menyusunnya sekali dari hasil olahan yang tersimpan. Hasilnya digambar server setelah halaman dimuat ulang.
 */
export function KhususAdd({
  recordingId,
  sessionType,
  upgrade = false,
}: {
  recordingId: string;
  sessionType: FormatSessionType;
  /** Bagian khusus sudah ada tetapi versi lama; disusun ulang dengan bahan mind map per jenis sesi. */
  upgrade?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/recordings/${recordingId}/format`, { method: "POST" }).catch(() => null);
    if (response?.ok) {
      router.refresh();
      return;
    }
    const body = (await response?.json().catch(() => null)) as { error?: unknown } | null;
    const message = typeof body?.error === "string" ? body.error : "Bagian khusus gagal disusun. Coba lagi beberapa saat lagi.";
    setError(t(message));
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-input bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm leading-relaxed text-muted-foreground">
        {busy
          ? t("Sedang menyusun dari hasil olahan rekaman ini. Biasanya kurang dari satu menit.")
          : upgrade
            ? t("Mind map rekaman ini masih bentuk umum. Bagian khususnya bisa disusun ulang supaya mind map mengikuti jenis sesinya, tanpa memproses ulang audio. Isi bagian khusus ikut diperbarui.")
            : t("Rekaman ini diproses sebelum bagian ini tersedia. Bisa disusun dari hasil olahan yang ada, tanpa memproses ulang audio.")}
        {error && (
          <span role="alert" className="mt-1 block text-destructive">
            {error}
          </span>
        )}
      </p>
      <Button className="h-10 shrink-0 gap-2 px-4" onClick={add} disabled={busy}>
        {busy ? <Spinner /> : <Sparkles className="size-4" aria-hidden="true" />}
        {t(upgrade ? UPGRADE_LABEL[sessionType] : LABEL[sessionType])}
      </Button>
    </div>
  );
}
