import { Settings } from "lucide-react";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Logo } from "@/components/brand/logo";
import type { StoredTheme } from "@/lib/theme/theme";
import { AppNav } from "./app-nav";
import { LanguageToggle } from "./language-switch";
import { ThemeToggle } from "./theme-toggle";
import { getT } from "@/lib/i18n/server";

/** Bilah atas halaman yang membutuhkan login. Dipasang sekali di layout `(app)`. */
export async function AppHeader({ name, email, theme }: { name: string; email: string; theme: StoredTheme }) {
  const t = await getT();
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
        <div className="flex items-center gap-6">
          <Link href="/beranda" aria-label={t("Soedirman-Talx, beranda")}>
            <Logo />
          </Link>
          <AppNav variant="top" />
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden px-2 py-1 text-right text-sm leading-tight sm:block">
            <span className="block font-bold text-nila-pekat">{name}</span>
            <span className="block text-muted-foreground">{email}</span>
          </div>
          <Link
            href="/pengaturan"
            aria-label={t("Pengaturan")}
            title={t("Pengaturan")}
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
          >
            <Settings className="size-4" aria-hidden="true" />
          </Link>
          <LanguageToggle signedIn />
          <ThemeToggle initial={theme} />
          <SignOutButton />
        </div>
      </div>
      <AppNav variant="bottom" />
    </header>
  );
}
