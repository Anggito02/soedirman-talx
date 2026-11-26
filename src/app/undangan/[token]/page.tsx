import { env } from "cloudflare:workers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";
import { JoinBrainButton } from "@/components/brains/join-brain-button";
import { getAccount } from "@/lib/account/bootstrap";
import { safeNextPath } from "@/lib/auth/next-path";
import { getSessionUser } from "@/lib/auth/server";
import { ROLE_LABEL, ROLE_NOTE } from "@/lib/brains/labels";
import { readAsUser } from "@/lib/db/client";
import { getT } from "@/lib/i18n/server";


export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Undangan")} — Soedirman-Talx` };
}

const inviteRow = z.object({
  brain_id: z.string(),
  brain_name: z.string(),
  role: z.enum(["owner", "editor", "viewer"]),
  inviter: z.string(),
  valid: z.boolean(),
  member: z.boolean(),
});

/**
 * Halaman tautan undangan Collective Brain. Tamu diarahkan masuk lebih dulu lalu kembali ke sini; pengguna yang sudah
 * masuk melihat brain dan peran yang ditawarkan, lalu memilih bergabung.
 */
export default async function UndanganPage({ params }: { params: Promise<{ token: string }> }) {
  const t = await getT();
  const { token } = await params;
  const path = safeNextPath(`/undangan/${token}`);
  const user = await getSessionUser();
  if (!user) redirect(path ? `/masuk?next=${encodeURIComponent(path)}` : "/masuk");
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL belum diisi");

  let invite: z.infer<typeof inviteRow> | null = null;
  if (path) {
    await getAccount(databaseUrl, user);
    const rows = await readAsUser(databaseUrl, user.id, (sql) => sql`select * from peek_brain_invite(${token})`);
    invite = inviteRow.safeParse(rows[0]).data ?? null;
  }

  return (
    <AuthShell>
      <div className="flex w-full max-w-md flex-col gap-6">
        {!invite || !invite.valid ? (
          <>
            <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">{t("Undangan tidak berlaku")}</h1>
            <p className="leading-relaxed text-muted-foreground">
              {t("Link ini sudah dicabut, kedaluwarsa, atau tidak lengkap. Minta link baru ke pemilik brain.")}</p>
            <Link href="/beranda" className="w-fit font-semibold text-nila underline-offset-4 hover:underline">
              {t("Ke beranda")}</Link>
          </>
        ) : (
          <>
            <div>
              <p className="text-sm font-semibold text-muted-foreground">{t("Undangan dari {nama}", { nama: invite.inviter })}</p>
              <h1 className="mt-1 text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">{invite.brain_name}</h1>
            </div>
            <div className="rounded-2xl border border-border bg-card px-5 py-4">
              <p className="font-bold text-nila-pekat">
                {t(invite.member ? "Collective Brain, peran lewat link ini: {peran}" : "Collective Brain, peranmu: {peran}", { peran: t(ROLE_LABEL[invite.role]) })}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(ROLE_NOTE[invite.role])}</p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {t("Anggota hanya melihat rekaman yang dimasukkan ke brain ini. Main Brain, Private Brain, dan rekamanmu yang lain tetap hanya untukmu.")}</p>
            </div>
            {invite.member ? (
              <Link
                href={`/brain/${invite.brain_id}`}
                className="inline-flex h-11 w-fit items-center rounded-lg bg-nila-latar px-5 font-semibold text-white hover:bg-nila-latar-hover"
              >
                {t("Kamu sudah anggota. Buka brain")}</Link>
            ) : (
              <JoinBrainButton token={token} />
            )}
          </>
        )}
      </div>
    </AuthShell>
  );
}
