"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";import { useT } from "@/lib/i18n/client";


export function DeleteRecordingButton({ recordingId, title }: { recordingId: string; title: string }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm(t("Hapus \"{v0}\"? Audio, transkrip, dan ringkasannya ikut terhapus dan tidak bisa dikembalikan.", { v0: title }))) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/recordings/${recordingId}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Rekaman gagal dihapus. Coba lagi.");
      router.push("/beranda");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Rekaman gagal dihapus."));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="outline" className="h-9 gap-2 bg-card px-3 text-sm text-destructive hover:text-destructive" onClick={remove} disabled={busy}>
        {busy && <Spinner />}
        {busy ? t("Menghapus…") : t("Hapus")}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
