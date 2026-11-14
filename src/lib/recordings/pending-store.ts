"use client";

/**
 * Penyangga potongan rekaman di IndexedDB (docs/PLAN.md bagian 7): potongan disimpan di sini sebelum
 * diunggah dan baru dihapus setelah server menerimanya. Bila koneksi putus atau tab tertutup, potongan
 * yang tertinggal bisa diunggah ulang saat halaman rekam dibuka lagi.
 */

const DB_NAME = "soedirman-talx";
const STORE = "potongan-tertunda";

export interface PendingChunk {
  recordingId: string;
  seq: number;
  blob: Blob;
  startMs: number;
  endMs: number;
  /** Diisi pada potongan terakhir: rekaman sudah dihentikan dan siap diproses. */
  finalDurationMs?: number;
  title: string;
  savedAt: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: ["recordingId", "seq"] });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Penyimpanan bisa tidak tersedia (mode privat, kuota penuh); rekaman tetap berjalan tanpa penyangga. */
export async function savePending(chunk: PendingChunk): Promise<boolean> {
  try {
    await run("readwrite", (store) => store.put(chunk));
    return true;
  } catch {
    return false;
  }
}

export async function removePending(recordingId: string, seq: number): Promise<void> {
  try {
    await run("readwrite", (store) => store.delete([recordingId, seq]));
  } catch {
    // Diabaikan: paling buruk potongan yang sama diunggah ulang, dan server menimpanya.
  }
}

export async function listPending(): Promise<PendingChunk[]> {
  try {
    return await run<PendingChunk[]>("readonly", (store) => store.getAll() as IDBRequest<PendingChunk[]>);
  } catch {
    return [];
  }
}
