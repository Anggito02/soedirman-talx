import { NextResponse, type NextRequest } from "next/server";

/**
 * Menitipkan alamat halaman ke header permintaan, supaya halaman yang sesinya perlu diperbarui bisa dikembalikan ke
 * alamat yang sama setelah lewat `/api/sesi/segarkan` (lihat `getSessionUser`). Tidak memanggil layanan login.
 */
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-app-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/", "/beranda", "/rekam", "/unggah", "/masuk", "/daftar", "/pengaturan", "/rekaman/:path*", "/brain/:path*", "/undangan/:path*"],
};
