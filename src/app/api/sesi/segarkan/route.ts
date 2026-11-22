import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth/server";
import { safeLocalPath } from "@/lib/auth/next-path";

/**
 * Memperbarui cookie sesi lalu kembali ke halaman asal. Neon Auth memperbarui sesinya lewat cookie sekitar sekali
 * sehari, dan cookie hanya boleh ditulis di rute seperti ini, bukan saat halaman dirender.
 */
export async function GET(request: Request) {
  const next = safeLocalPath(new URL(request.url).searchParams.get("next"));
  const { data } = await getAuth().getSession().catch(() => ({ data: null }));
  // Penanda sekali pakai: bila halaman tujuan masih gagal memperbarui sesi, ia tidak mengalihkan ke sini lagi.
  redirect(data?.user ? withRefreshMark(next) : "/masuk");
}

function withRefreshMark(path: string): string {
  if (/[?&]segar=1(&|$)/.test(path)) return path;
  return `${path}${path.includes("?") ? "&" : "?"}segar=1`;
}
