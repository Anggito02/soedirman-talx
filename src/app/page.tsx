import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4 py-10">
      <h1 className="text-3xl font-semibold">Record to Summary</h1>
      <p className="text-muted-foreground">
        Rekam sesi belajar, interview, atau rapat. Setelah rekaman selesai, aplikasi menyusun transkrip,
        ringkasan, dan peta pengetahuannya.
      </p>
      <div className="flex gap-3">
        <Button render={<Link href="/masuk" />}>Masuk</Button>
        <Button variant="outline" render={<Link href="/daftar" />}>
          Daftar
        </Button>
      </div>
    </main>
  );
}
