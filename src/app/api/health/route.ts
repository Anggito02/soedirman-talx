import { getAuth } from "@/lib/auth/server";

export async function GET(request: Request) {
  // DIAGNOSIS SEMENTARA (hapus setelah login produksi beres): hanya nama dan keberadaan, tanpa nilai.
  if (new URL(request.url).searchParams.has("diag")) {
    const names = ["DATABASE_URL", "NEON_AUTH_BASE_URL", "NEON_AUTH_COOKIE_SECRET"];
    const present = Object.fromEntries(names.map((n) => [n, Boolean(process.env[n])]));
    let auth = "ok";
    let upstream = "";
    try {
      const a = getAuth();
      const res = await a.handler().GET(new Request(new URL("/api/auth/get-session", request.url)), {
        params: Promise.resolve({ path: ["get-session"] }),
      });
      upstream = `status ${res.status} ${(await res.text()).slice(0, 300)}`;
    } catch (cause) {
      auth = `${(cause as Error).name}: ${(cause as Error).message}`.slice(0, 300);
    }
    let direct: string;
    try {
      const base = process.env.NEON_AUTH_BASE_URL ?? "";
      const r = await fetch(`${base.replace(/\/$/, "")}/get-session`, { headers: { origin: new URL(request.url).origin } });
      direct = `status ${r.status} ${(await r.text()).slice(0, 300)}`;
    } catch (cause) {
      direct = `${(cause as Error).name}: ${(cause as Error).message}`.slice(0, 300);
    }
    return Response.json({ ok: true, present, auth, upstream, direct });
  }
  return Response.json({ ok: true, app: "soedirman-talx" });
}
