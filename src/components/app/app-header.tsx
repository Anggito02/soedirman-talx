import { Settings } from "lucide-react";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Logo } from "@/components/brand/logo";
import type { StoredTheme } from "@/lib/theme/theme";
import { AppNav } from "./app-nav";
import { ThemeToggle } from "./theme-toggle";

/** Bilah atas halaman yang membutuhkan login. Dipasang sekali di layout `(app)`. */
export function AppHeader({ name, email, theme }: { name: string; email: string; theme: StoredTheme }) {
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
        <div className="flex items-center gap-6">
          <Link href="/beranda" aria-label="Soedirman-Talx, beranda">
            <Logo />
          </Link>
          <AppNav variant="top" />
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/pengaturan"
            title="Pengaturan"
            className="hidden rounded-lg px-2 py-1 text-right text-sm leading-tight hover:bg-secondary sm:block"
          >
            <span className="block font-bold text-nila-pekat">{name}</span>
            <span className="block text-muted-foreground">{email}</span>
          </Link>
          <Link
            href="/pengaturan"
            aria-label="Pengaturan"
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-nila-pekat sm:hidden"
          >
            <Settings className="size-4" aria-hidden="true" />
          </Link>
          <ThemeToggle initial={theme} />
          <SignOutButton />
        </div>
      </div>
      <AppNav variant="bottom" />
    </header>
  );
}
