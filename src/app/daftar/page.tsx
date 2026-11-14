import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { getSessionUser } from "@/lib/auth/server";

export const metadata = { title: "Daftar — Record to Summary" };

export default async function DaftarPage() {
  if (await getSessionUser()) redirect("/beranda");
  return (
    <AuthShell>
      <AuthForm mode="daftar" />
    </AuthShell>
  );
}
