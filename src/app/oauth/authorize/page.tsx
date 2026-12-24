import { env } from "cloudflare:workers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { ConsentButtons } from "@/components/oauth/consent-buttons";
import { getAccount } from "@/lib/account/bootstrap";
import { SCOPE_LABEL, type ApiScope } from "@/lib/admin/roles";
import { safeNextPath } from "@/lib/auth/next-path";
import { getSessionUser } from "@/lib/auth/server";
import { isDisabledAccountError } from "@/lib/db/client";
import { getT } from "@/lib/i18n/server";
import { authorizeParams, authorizeProblem, parseScopes, redirectWith } from "@/lib/oauth/protocol";
import { readClientInfo } from "@/lib/oauth/store";

type SearchParams = Record<string, string | string[] | undefined>;

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Hubungkan aplikasi")} — Soedirman-Talx` };
}

/**
 * Halaman persetujuan OAuth (docs/PLAN.md bagian 41.2). Tamu masuk dulu lalu kembali ke sini. Aplikasi atau alamat
 * kembali yang tidak dikenal hanya ditampilkan sebagai galat, tanpa mengalihkan ke mana pun; galat lain dikirim balik
 * ke aplikasi lewat `redirect_uri`.
 */
export default async function OAuthAuthorizePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getT();
  const flat = Object.fromEntries(Object.entries(await searchParams).filter((e): e is [string, string] => typeof e[1] === "string"));
  const path = safeNextPath(`/oauth/authorize?${new URLSearchParams(flat).toString()}`);
  const user = await getSessionUser();
  if (!user) redirect(path ? `/masuk?next=${encodeURIComponent(path)}` : "/masuk");
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL belum diisi");

  const parsed = authorizeParams.safeParse(flat);
  const client = parsed.success ? await readClientInfo(databaseUrl, parsed.data.client_id) : null;
  if (!parsed.success || !client || !client.redirectUris.includes(parsed.data.redirect_uri)) {
    return (
      <AuthShell>
        <div className="flex w-full max-w-md flex-col gap-4">
          <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">{t("Permintaan izin tidak valid")}</h1>
          <p className="leading-relaxed text-muted-foreground">
            {t("Aplikasi ini tidak terdaftar, sedang dinonaktifkan, atau alamat kembalinya tidak cocok. Hubungi pembuat aplikasi tersebut.")}
          </p>
          <Link href="/beranda" className="w-fit font-semibold text-nila underline-offset-4 hover:underline">
            {t("Ke beranda")}
          </Link>
        </div>
      </AuthShell>
    );
  }
  const params = parsed.data;
  const problem = authorizeProblem(params, client.scopes);
  if (problem) redirect(redirectWith(params.redirect_uri, { error: problem, state: params.state }));

  try {
    await getAccount(databaseUrl, user);
  } catch (error) {
    if (!isDisabledAccountError(error)) throw error;
    return (
      <AuthShell>
        <div className="flex w-full max-w-md flex-col gap-4">
          <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">{t("Akun ini dinonaktifkan")}</h1>
          <p className="leading-relaxed text-muted-foreground">{t("Akun yang dinonaktifkan admin tidak bisa menghubungkan aplikasi.")}</p>
        </div>
      </AuthShell>
    );
  }

  const scopes = parseScopes(params.scope) ?? [];
  return (
    <AuthShell>
      <div className="flex w-full max-w-md flex-col gap-6">
        <div>
          <p className="text-sm font-semibold text-muted-foreground">{t("Hubungkan aplikasi")}</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">
            {t("{nama} ingin mengakses akun Soedirman-Talx-mu", { nama: client.name })}
          </h1>
          {client.description && <p className="mt-2 leading-relaxed text-muted-foreground">{client.description}</p>}
        </div>
        <div className="rounded-2xl border border-border bg-card px-5 py-4">
          <p className="font-bold text-nila-pekat">{t("Aplikasi ini akan bisa:")}</p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed">
            {scopes.map((scope) => (
              <li key={scope}>{t(SCOPE_LABEL[scope as ApiScope])}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {t("Aplikasi ini hanya bisa membaca rekaman yang dibuatnya sendiri, bukan rekaman dan brain-mu yang lain. Izin bisa dicabut kapan saja di Pengaturan.")}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">{t("Masuk sebagai {email}", { email: user.email })}</p>
        <ConsentButtons params={params} />
      </div>
    </AuthShell>
  );
}
