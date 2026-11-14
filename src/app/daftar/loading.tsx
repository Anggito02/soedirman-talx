import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";

export default function Loading() {
  return (
    <AuthShell>
      <AuthFormSkeleton mode="daftar" label="Memuat halaman daftar" />
    </AuthShell>
  );
}
