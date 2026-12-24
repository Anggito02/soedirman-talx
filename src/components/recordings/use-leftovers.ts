import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { finishRecording, uploadChunk } from "@/lib/recordings/client";
import { listPending, removePending, type PendingChunk } from "@/lib/recordings/pending-store";
import { startNavigationProgress } from "@/components/nav/navigation-progress";

/** Potongan yang tertinggal di perangkat dari perekaman sebelumnya, dan cara mengunggahnya lagi. */
export function useLeftovers(setError: (message: string | null) => void) {
  const t = useT();
  const router = useRouter();
  const [leftovers, setLeftovers] = useState<PendingChunk[]>([]);
  const [recovering, setRecovering] = useState(false);

  const refresh = useCallback(async () => setLeftovers(await listPending()), []);
  useEffect(() => {
    void listPending().then(setLeftovers);
  }, []);

  /** Mengunggah potongan yang tertinggal, lalu memulai pemrosesannya. */
  async function recover() {
    setRecovering(true);
    setError(null);
    const groups = new Map<string, PendingChunk[]>();
    for (const chunk of leftovers) groups.set(chunk.recordingId, [...(groups.get(chunk.recordingId) ?? []), chunk]);
    let lastId: string | null = null;
    try {
      for (const [recordingId, chunks] of groups) {
        for (const chunk of chunks.sort((a, b) => a.seq - b.seq)) {
          await uploadChunk(recordingId, chunk.seq, chunk.blob, chunk);
          await removePending(recordingId, chunk.seq);
        }
        await finishRecording(recordingId, Math.max(...chunks.map((c) => c.endMs))).catch(() => {});
        lastId = recordingId;
      }
      setLeftovers([]);
      if (lastId) {
        startNavigationProgress();
        router.push(`/rekaman/${lastId}`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? t(cause.message) : t("Upload ulang gagal. Coba lagi."));
      await refresh();
    } finally {
      setRecovering(false);
    }
  }

  return { leftovers, recovering, refresh, recover };
}
