import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getSessionUser } from "@/lib/auth/server";

export const metadata = { title: "Daftar — Record to Summary" };

export default async function DaftarPage() {
  if (await getSessionUser()) redirect("/beranda");
  return <AuthForm mode="daftar" />;
}
