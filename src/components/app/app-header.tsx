import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Logo } from "@/components/brand/logo";
import { AppNav } from "./app-nav";

/** Bilah atas halaman yang membutuhkan login. Dipasang sekali di layout `(app)`. */
export function AppHeader({ name, email }: { name: string; email: string }) {
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
        <div className="flex items-center gap-6">
          <Link href="/beranda" aria-label="Soedirman-Talx, beranda">
            <Logo />
          </Link>
          <AppNav variant="top" />
        </div>
        <div className="flex items-center gap-4">
          <p className="hidden text-right text-sm leading-tight sm:block">
            <span className="block font-bold text-nila-pekat">{name}</span>
            <span className="block text-muted-foreground">{email}</span>
          </p>
          <SignOutButton />
        </div>
      </div>
      <AppNav variant="bottom" />
    </header>
  );
}
