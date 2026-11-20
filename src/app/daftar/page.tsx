import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { safeNextPath } from "@/lib/auth/next-path";
import { getSessionUser } from "@/lib/auth/server";

export const metadata = { title: "Daftar — Soedirman-Talx" };

export default async function DaftarPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNextPath((await searchParams).next);
  if (await getSessionUser()) redirect(next ?? "/beranda");
  return (
    <AuthShell>
      <AuthForm mode="daftar" next={next} />
    </AuthShell>
  );
}
