import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ensureAccount } from "@/lib/account/bootstrap";
import { getSessionUser } from "@/lib/auth/server";

export const metadata = { title: "Beranda — Record to Summary" };

export default async function BerandaPage() {
  const user = await getSessionUser();
  if (!user) redirect("/masuk");

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL belum diisi");
  const account = await ensureAccount(databaseUrl, user);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-6 px-4 py-10">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Halo, {account.profile.name}</h1>
          <p className="text-sm text-muted-foreground">{user.email}</p>
        </div>
        <SignOutButton />
      </header>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{account.mainBrain.name}</CardTitle>
            <CardDescription>Dasar pengetahuan pribadimu. Hanya kamu yang bisa melihatnya.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">Belum ada rekaman.</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{account.workspace.name}</CardTitle>
            <CardDescription>Tempat brain bersama tim.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">Kamu admin workspace ini.</CardContent>
        </Card>
      </div>
      <p className="text-sm text-muted-foreground">Fitur rekam dan unggah rekaman sedang dibangun.</p>
    </main>
  );
}
