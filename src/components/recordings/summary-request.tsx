"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import { SESSION_TYPES, type SessionTypeValue } from "@/lib/recordings/limits";
import { cn } from "@/lib/utils";
import { z } from "zod";

/** Balasan galat rute API (`jsonError`): teks bahasa Indonesia yang diterjemahkan di browser. */
const errorBody = z.object({ error: z.string() });

/** Memanggil tombol "Buat summary" (docs/PLAN.md bagian 29), lalu menyegarkan halaman. */
function useRequestSummary(recordingId: string) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function request(body: { sessionType?: SessionTypeValue; ulang?: true } = {}) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/recordings/${recordingId}/summary`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const body = errorBody.safeParse(await response.json().catch(() => null));
        throw new Error(t(body.success ? body.data.error : "Permintaan gagal."));
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Permintaan gagal."));
      setBusy(false);
    }
  }
  return { busy, error, request };
}

/** Panel di halaman rekaman, di tempat summary nanti tampil. */
export function SummaryRequestPanel({ recordingId, sessionType }: { recordingId: string; sessionType: SessionTypeValue }) {
  const t = useT();
  const { busy, error, request } = useRequestSummary(recordingId);
  const [type, setType] = useState(sessionType);
  // Jenis sesi rekaman berubah dari luar (mis. muat ulang setelah diubah di tempat lain): pilihan ikut berubah.
  const [seen, setSeen] = useState(sessionType);
  if (sessionType !== seen) {
    setSeen(sessionType);
    setType(sessionType);
  }
  return (
    <section
      aria-labelledby="summary-siap"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-6 py-6 sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <h2 id="summary-siap" className="font-bold text-nila-pekat">
          {t("Transkrip siap, summary belum dibuat")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Periksa dulu transkrip, nama pembicara, jenis sesi, dan brain bila ada yang perlu dikoreksi. Summary, peta pengetahuan, dan ringkasan pembicara disusun setelah tombol ini diklik.")}
        </p>
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:items-end">
        <label className="flex items-center gap-2 text-sm font-semibold text-nila-pekat">
          {t("Jenis sesi")}
          <select
            className="h-9 rounded-lg border border-input bg-background px-2 text-sm font-normal text-foreground"
            value={type}
            disabled={busy}
            onChange={(e) => setType(e.target.value as SessionTypeValue)}
          >
            {SESSION_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.label)}
              </option>
            ))}
          </select>
        </label>
        <Button className="h-11 gap-2 px-5" onClick={() => void request(type === sessionType ? {} : { sessionType: type })} disabled={busy}>
          {busy ? <Spinner /> : <Sparkles aria-hidden="true" />}
          {t("Buat summary")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive sm:basis-full">
          {error}
        </p>
      )}
    </section>
  );
}

/**
 * Keterangan di atas summary bila rekaman masuk atau keluar dari Main Brain setelah summary-nya disusun
 * (docs/PLAN.md bagian 30). Summary lama tetap tampil; jatah AI hanya terpakai bila tombol diklik.
 */
export function ResummaryNotice({ recordingId, inMainBrain }: { recordingId: string; inMainBrain: boolean }) {
  const t = useT();
  const { busy, error, request } = useRequestSummary(recordingId);
  return (
    <section
      aria-labelledby="konteks-berubah"
      className="flex flex-col gap-3 rounded-2xl border border-kunyit/50 bg-accent px-5 py-4 text-accent-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <h2 id="konteks-berubah" className="font-bold">
          {t("Konteks summary sudah berubah")}
        </h2>
        <p className="mt-1 text-sm">
          {inMainBrain
            ? t("Rekaman ini sekarang masuk Main Brain, tetapi summary di bawah disusun netral, tanpa konteks dan preferensi summary pribadimu.")
            : t("Rekaman ini sudah tidak masuk Main Brain, tetapi summary di bawah masih disusun dengan konteks dan preferensi summary pribadimu.")}
        </p>
      </div>
      <Button className="h-11 shrink-0 gap-2 px-5" onClick={() => void request({ ulang: true })} disabled={busy}>
        {busy ? <Spinner /> : <Sparkles aria-hidden="true" />}
        {t("Susun ulang summary")}
      </Button>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive sm:basis-full">
          {error}
        </p>
      )}
    </section>
  );
}

/** Tombol kecil di kartu rekaman di Beranda dan halaman brain. */
export function SummaryRequestButton({ recordingId, className }: { recordingId: string; className?: string }) {
  const t = useT();
  const { busy, error, request } = useRequestSummary(recordingId);
  return (
    <span className={cn("flex flex-col items-start gap-1", className)}>
      <Button size="sm" variant="outline" className="tap gap-1.5" onClick={() => void request()} disabled={busy}>
        {busy ? <Spinner className="size-3.5" /> : <Sparkles aria-hidden="true" className="size-3.5" />}
        {t("Buat summary")}
      </Button>
      {error && (
        <span role="alert" className="text-xs font-medium text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
