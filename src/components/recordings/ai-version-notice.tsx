"use client";

import { RefreshCw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import type { MapKind } from "@/lib/maps/edit-doc";
import { cn } from "@/lib/utils";
import { z } from "zod";
import { callMap, readJson } from "./map-edit-session";

const lockVersion = z.object({ edit: z.object({ version: z.number().int().min(1) }) });

/**
 * Tanda "Ada versi AI baru" (docs/PLAN.md bagian 35, potongan 5): summary disusun ulang setelah peta disunting, jadi
 * bahan AI-nya berubah. Suntingan tetap dipertahankan; pembaca bisa melihat versi AI, membandingkan keduanya
 * berdampingan, atau (bila boleh menyunting) mengganti suntingan dengan versi AI.
 */

type Mode = "suntingan" | "ai" | "banding";

export function AiVersionNotice({
  edited,
  ai,
  replace,
}: {
  edited: ReactNode;
  ai: ReactNode;
  /** Ada bila pembaca boleh menyunting versi ini. */
  replace?: { recordingId: string; brainId: string; kind: MapKind; aiDoc: unknown; sourceHash: string; aiSeal: string | null; version: number } | null;
}) {
  const t = useT();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("suntingan");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, confirmDialog] = useConfirm();

  async function replaceWithAi() {
    if (!replace) return;
    const question = t("Ganti suntingan dengan versi AI terbaru? Suntinganmu tetap bisa dipulihkan lewat Riwayat.");
    if (!(await confirm(question, { confirmLabel: t("Ganti dengan versi AI") }))) return;
    setBusy(true);
    setError(null);
    const target = { brainId: replace.brainId, kind: replace.kind };
    try {
      const lock = await callMap(replace.recordingId, { aksi: "kunci", ...target, awal: replace.aiDoc, sidik: replace.sourceHash });
      if (lock.status === 423) throw new Error(t("Peta ini sedang disunting orang lain. Coba lagi nanti."));
      const locked = lock.ok ? await readJson(lock, lockVersion) : null;
      if (!locked) throw new Error(t("Peta gagal diganti. Coba lagi."));
      const { edit } = locked;
      const saved = await callMap(replace.recordingId, {
        aksi: "simpan",
        ...target,
        doc: replace.aiDoc,
        versi: edit.version,
        sidik: replace.sourceHash,
        lepas: true,
        // Sama dengan versi AI bersegel server: tidak dianggap suntingan (docs/PLAN.md bagian 36 dan 38).
        ai: replace.aiSeal ? { sidik: replace.sourceHash, segel: replace.aiSeal } : undefined,
      });
      if (!saved.ok) throw new Error(t("Peta gagal diganti. Coba lagi."));
      router.refresh();
    } catch (cause) {
      await callMap(replace.recordingId, { aksi: "lepas", ...target }).catch(() => null);
      setError(cause instanceof Error ? cause.message : t("Peta gagal diganti. Coba lagi."));
    } finally {
      setBusy(false);
    }
  }

  const tab = (value: Mode, label: string) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => setMode(value)}
      className={cn(
        "tap rounded-md px-2.5 py-1 text-sm font-semibold",
        mode === value ? "bg-card text-nila-pekat shadow-sm" : "text-accent-foreground hover:bg-card/60",
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      {confirmDialog}
      <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-kunyit/50 bg-accent px-4 py-3 text-accent-foreground">
        <Sparkles aria-hidden="true" className="size-4 shrink-0" />
        <p className="mr-auto text-sm font-semibold">{t("Ada versi AI baru sejak peta ini disunting.")}</p>
        <div className="flex flex-wrap gap-1 rounded-lg bg-accent-foreground/10 p-0.5">
          {tab("suntingan", t("Suntingan"))}
          {tab("ai", t("Versi AI"))}
          {tab("banding", t("Bandingkan"))}
        </div>
        {replace && (
          <Button size="sm" variant="outline" className="tap gap-1.5" onClick={() => void replaceWithAi()} disabled={busy}>
            {busy ? <Spinner className="size-3.5" /> : <RefreshCw aria-hidden="true" className="size-3.5" />}
            {t("Ganti dengan versi AI")}
          </Button>
        )}
        {error && (
          <p role="alert" className="basis-full text-sm font-medium text-destructive">
            {error}
          </p>
        )}
      </div>
      {mode === "banding" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-label={t("Suntingan")} className="flex min-w-0 flex-col gap-2">
            <h4 className="text-sm font-bold text-nila-pekat">{t("Suntingan")}</h4>
            {edited}
          </section>
          <section aria-label={t("Versi AI")} className="flex min-w-0 flex-col gap-2">
            <h4 className="text-sm font-bold text-nila-pekat">{t("Versi AI")}</h4>
            {ai}
          </section>
        </div>
      ) : mode === "ai" ? (
        ai
      ) : (
        edited
      )}
    </div>
  );
}
