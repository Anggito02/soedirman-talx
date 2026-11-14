import { Logo } from "@/components/brand/logo";
import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";

/**
 * Kerangka formulir masuk dan daftar, ditampilkan di dalam AuthShell selama halaman dimuat.
 * Tinggi tiap baris mengikuti AuthForm supaya formulir tidak melompat saat tiba (AuthShell
 * memusatkan isinya secara vertikal di layar lebar).
 */
export function AuthFormSkeleton({ mode, label }: { mode: "masuk" | "daftar"; label: string }) {
  const fields = mode === "daftar" ? 3 : 2;
  return (
    <div className="w-full max-w-[25rem]">
      <LoadingAnnouncement label={label} />
      <Logo className="lg:hidden" />
      {/* Judul: text-3xl, tinggi baris 36px. */}
      <Skeleton className="mt-8 h-9 w-56 lg:mt-0" />
      {/* Deskripsi: mt-2, satu baris 24px. */}
      <Skeleton className="mt-2 h-6 w-72 max-w-full" />
      <div className="mt-8 flex flex-col gap-5">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-11 w-full rounded-lg" />
            {/* Petunjuk "Minimal 8 karakter." di bawah kata sandi pada formulir daftar. */}
            {mode === "daftar" && i === fields - 1 && <Skeleton className="h-5 w-32" />}
          </div>
        ))}
        <Skeleton className="mt-1 h-12 w-full rounded-lg" />
      </div>
      {/* Baris "Belum punya akun? / Sudah punya akun?". */}
      <Skeleton className="mt-6 h-5 w-48" />
    </div>
  );
}
