/**
 * Membaca tanpa internet (docs/PLAN.md bagian 25, bagian 4). Kunci akun memisahkan simpanan halaman per akun di
 * perangkat yang sama. Isinya hash, bukan id pengguna, karena ikut tertulis di HTML dan nama cache.
 */

const ACCOUNT_KEY_LENGTH = 32;

/** Kunci akun untuk cache offline: 32 karakter heksadesimal pertama SHA-256 id pengguna. */
export async function offlineAccountKey(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`baca:${userId}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, ACCOUNT_KEY_LENGTH);
}

/** Menghapus semua simpanan halaman offline di perangkat ini; dipanggil sebelum keluar akun. */
export async function forgetOfflinePages(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "keluar" });
    if ("caches" in window) {
      for (const name of await caches.keys()) {
        if (name.startsWith("baca-")) await caches.delete(name);
      }
    }
  } catch {
    // Browser tanpa service worker atau cache: tidak ada yang perlu dihapus.
  }
}
