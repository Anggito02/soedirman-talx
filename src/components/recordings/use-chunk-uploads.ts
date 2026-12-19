import { useCallback, useRef, useState } from "react";
import { uploadChunk } from "@/lib/recordings/client";
import { removePending, savePending, type PendingChunk } from "@/lib/recordings/pending-store";

/**
 * Antrean unggah potongan rekaman: tiap potongan disimpan ke IndexedDB, diunggah berurutan, dan baru dihapus dari
 * penyangga setelah diterima server.
 */
export function useChunkUploads() {
  const [saved, setSaved] = useState(0);
  const [waiting, setWaiting] = useState(0);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const failedRef = useRef(false);
  const lostRef = useRef(false);

  const add = useCallback(async (chunk: PendingChunk): Promise<void> => {
    // Gagal menyimpan ke IndexedDB (kuota penuh, mode privat) tidak boleh memutus rantai: potongan tetap diunggah
    // langsung dari memori, hanya tanpa cadangan di perangkat.
    const persisted = await savePending(chunk).catch(() => false);
    setWaiting((n) => n + 1);
    queueRef.current = queueRef.current.then(async () => {
      try {
        await uploadChunk(chunk.recordingId, chunk.seq, chunk.blob, chunk);
        await removePending(chunk.recordingId, chunk.seq);
        setSaved((n) => n + 1);
      } catch {
        failedRef.current = true;
        // Tanpa salinan di perangkat, potongan ini tidak bisa diunggah ulang nanti.
        if (!persisted) lostRef.current = true;
      } finally {
        setWaiting((n) => n - 1);
      }
    });
  }, []);

  const reset = useCallback(() => {
    failedRef.current = false;
    lostRef.current = false;
    setSaved(0);
  }, []);

  /** Menunggu semua potongan selesai dicoba. `"lost"`: ada yang gagal dan tidak punya salinan di perangkat. */
  const settle = useCallback(async (): Promise<"ok" | "failed" | "lost"> => {
    await queueRef.current;
    if (!failedRef.current) return "ok";
    return lostRef.current ? "lost" : "failed";
  }, []);

  return { saved, waiting, add, reset, settle };
}
