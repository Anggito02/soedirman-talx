"use client";

type AuthClient = ReturnType<typeof import("@neondatabase/auth/next").createAuthClient>;

let client: Promise<AuthClient> | undefined;

/**
 * Klien login di browser; berbicara dengan /api/auth di aplikasi ini.
 *
 * Paketnya dimuat saat pertama dipakai (di dalam event handler), tidak lewat import biasa:
 * komponen client ikut dievaluasi saat render di server, dan paket ini menjalankan timer
 * atau nilai acak saat dimuat, yang dilarang Workers di luar penanganan permintaan.
 */
export function getAuthClient(): Promise<AuthClient> {
  client ??= import("@neondatabase/auth/next")
    .then((m) => m.createAuthClient())
    .catch((cause: unknown) => {
      // Jangan simpan kegagalan: percobaan berikutnya harus memuat ulang paketnya.
      client = undefined;
      throw cause;
    });
  return client;
}
