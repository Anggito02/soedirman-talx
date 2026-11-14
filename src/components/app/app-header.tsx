import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Logo } from "@/components/brand/logo";
import { LinkPending } from "@/components/nav/link-pending";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/beranda", label: "Beranda" },
  { href: "/rekam", label: "Rekam" },
  { href: "/unggah", label: "Unggah" },
] as const;

/** Bilah atas halaman yang membutuhkan login. */
export function AppHeader({
  name,
  email,
  current,
}: {
  name: string;
  email: string;
  current?: (typeof NAV)[number]["href"];
}) {
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
        <div className="flex items-center gap-6">
          <Link href="/beranda" aria-label="Soedirman-Talx, beranda">
            <Logo />
          </Link>
          <nav aria-label="Menu utama" className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current === item.href ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-nila-pekat",
                  current === item.href && "bg-secondary text-nila-pekat",
                )}
              >
                <LinkPending>{item.label}</LinkPending>
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-4">
          <p className="hidden text-right text-sm leading-tight sm:block">
            <span className="block font-bold text-nila-pekat">{name}</span>
            <span className="block text-muted-foreground">{email}</span>
          </p>
          <SignOutButton />
        </div>
      </div>
      <nav aria-label="Menu utama" className="flex border-t border-border md:hidden">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current === item.href ? "page" : undefined}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-1.5 py-2.5 text-sm font-semibold text-muted-foreground",
              current === item.href && "text-nila-pekat shadow-[inset_0_-2px_0_var(--nila)]",
            )}
          >
            <LinkPending>{item.label}</LinkPending>
          </Link>
        ))}
      </nav>
    </header>
  );
}
