import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** Penanda sedang memproses. Selalu dipasangkan dengan teks, jadi ikonnya disembunyikan dari pembaca layar. */
export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle aria-hidden="true" className={cn("size-4 shrink-0 motion-safe:animate-spin", className)} />;
}
