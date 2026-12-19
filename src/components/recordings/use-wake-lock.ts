import { useCallback, useRef } from "react";

interface WakeLockLike {
  release(): Promise<void>;
}

/** Meminta layar tetap menyala; `null` bila browser tidak mendukung atau menolak. */
async function acquire(): Promise<WakeLockLike | null> {
  const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockLike> } };
  return (await nav.wakeLock?.request("screen").catch(() => null)) ?? null;
}

/** Menjaga layar tetap menyala. Layar yang dimatikan melepasnya, jadi `request` boleh dipanggil berulang. */
export function useWakeLock() {
  const lockRef = useRef<WakeLockLike | null>(null);
  const wantedRef = useRef(false);

  const request = useCallback(async () => {
    wantedRef.current = true;
    const lock = await acquire();
    // Perekaman bisa sudah selesai atau halaman ditinggalkan selama permintaan berjalan; jangan biarkan layar menyala.
    if (lock && !wantedRef.current) {
      void lock.release().catch(() => {});
      return;
    }
    lockRef.current = lock;
  }, []);

  const release = useCallback(() => {
    wantedRef.current = false;
    void lockRef.current?.release().catch(() => {});
    lockRef.current = null;
  }, []);

  return { request, release };
}
