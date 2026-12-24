import { AuthShell } from "@/components/auth/auth-shell";
import { CardPageSkeleton } from "@/components/auth/consent-skeleton";

export default function Loading() {
  return (
    <AuthShell>
      <CardPageSkeleton label="Memuat permintaan izin" />
    </AuthShell>
  );
}
