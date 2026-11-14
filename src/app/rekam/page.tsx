import { AppHeader } from "@/components/app/app-header";
import { Recorder } from "@/components/recordings/recorder";
import { requirePageUser } from "@/lib/auth/page";

export const metadata = { title: "Rekam — Soedirman-Talx" };

export default async function RekamPage() {
  const { user } = await requirePageUser();
  return (
    <div className="min-h-screen">
      <AppHeader name={user.name} email={user.email} current="/rekam" />
      <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:py-14">
        <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">Rekam sesi</h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          Rekaman disimpan per 5 menit dan langsung diunggah, jadi sesi panjang tetap aman walau koneksi sempat putus.
          Di iPhone, layar harus tetap menyala selama merekam.
        </p>
        <div className="mt-8">
          <Recorder />
        </div>
      </main>
    </div>
  );
}
