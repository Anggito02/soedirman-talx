import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy (dulu bernama middleware; konvensi Next.js 16, didukung vinext).
 *
 * Menitipkan alamat halaman ke header permintaan, supaya halaman yang sesinya perlu diperbarui bisa dikembalikan ke
 * alamat yang sama setelah lewat `/api/sesi/segarkan` (lihat `getSessionUser`). Tidak memanggil layanan login.
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-app-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  const response = NextResponse.next({ request: { headers } });
  // Link berbagi publik (docs/PLAN.md bagian 27): tidak diindeks, alamatnya (berisi token) tidak dikirim ke situs lain,
  // dan tidak disimpan di cache bersama.
  if (request.nextUrl.pathname.startsWith("/bagikan/")) {
    response.headers.set("x-robots-tag", "noindex, nofollow");
    response.headers.set("referrer-policy", "no-referrer");
    response.headers.set("cache-control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: ["/", "/beranda", "/rekam", "/unggah", "/masuk", "/daftar", "/pengaturan", "/rekaman/:path*", "/brain/:path*", "/undangan/:path*", "/bagikan/:path*", "/oauth/:path*"],
};
