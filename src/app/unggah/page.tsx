import { AppHeader } from "@/components/app/app-header";
import { Uploader } from "@/components/recordings/uploader";
import { requirePageUser } from "@/lib/auth/page";

export const metadata = { title: "Unggah — Soedirman-Talx" };

export default async function UnggahPage() {
  const { user } = await requirePageUser();
  return (
    <div className="min-h-screen">
      <AppHeader name={user.name} email={user.email} current="/unggah" />
      <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:py-14">
        <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">Unggah rekaman</h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          Dari perekam HP, alat perekam, Zoom, atau WhatsApp. Hasilnya sama dengan rekam langsung: transkrip, ringkasan,
          dan peta pengetahuan.
        </p>
        <div className="mt-8">
          <Uploader />
        </div>
      </main>
    </div>
  );
}
