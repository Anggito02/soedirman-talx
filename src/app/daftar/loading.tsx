import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";

export default function Loading() {
  return (
    <AuthShell>
      <AuthFormSkeleton fields={3} label="Memuat halaman daftar" />
    </AuthShell>
  );
}
