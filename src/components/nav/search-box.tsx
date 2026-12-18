"use client";

import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import { MAX_QUERY_LENGTH } from "@/lib/paging";

/** Jeda setelah berhenti mengetik sebelum mencari, supaya server tidak dipanggil di setiap huruf. */
const DEBOUNCE_MS = 350;

/**
 * Cari judul di sebuah daftar (docs/PLAN.md bagian 32). Kata disimpan di alamat (`?q=`); halaman daftar kembali ke 1
 * (`resetParam`). Daftarnya digambar ulang server, dan spinner tampil selama menunggu.
 */
export function SearchBox({ label, placeholder, resetParam = "halaman" }: { label: string; placeholder: string; resetParam?: string }) {
  const t = useT();
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = searchParams.get("q") ?? "";
  const [value, setValue] = useState(current);
  // Kata di alamat bisa berubah dari luar (mis. tombol Kembali); kotak ikut berubah, kecuali perubahan itu berasal dari
  // kotak ini sendiri, supaya ketikan yang sedang berjalan tidak tertimpa.
  const [synced, setSynced] = useState(current);
  const [pushed, setPushed] = useState<string | null>(null);
  if (current !== synced) {
    setSynced(current);
    if (current !== pushed) setValue(current);
    // Perubahan dari kotak ini sudah diterapkan; perubahan berikutnya (mis. Kembali ke kata yang sama) datang dari luar.
    setPushed(null);
  }
  const [pending, startTransition] = useTransition();
  const timer = useRef<number | undefined>(undefined);

  function go(next: string) {
    window.clearTimeout(timer.current);
    const query = next.replace(/\s+/g, " ").trim();
    if (query === current.trim()) return;
    const params = new URLSearchParams(searchParams.toString());
    if (query) params.set("q", query);
    else params.delete("q");
    params.delete(resetParam);
    setPushed(query);
    const text = params.toString();
    startTransition(() => router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false }));
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        go(value);
      }}
      className="relative w-full sm:max-w-sm"
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">
        {pending ? <Spinner /> : <Search aria-hidden="true" className="size-4" />}
      </span>
      <input
        id={id}
        type="search"
        value={value}
        maxLength={MAX_QUERY_LENGTH}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="search"
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => go(next), DEBOUNCE_MS);
        }}
        className="h-11 w-full rounded-lg border border-input bg-card pr-10 pl-9 text-[15px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            setValue("");
            go("");
          }}
          aria-label={t("Hapus pencarian")}
          className="tap absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      )}
      <span className="sr-only" role="status">
        {pending ? t("Mencari…") : ""}
      </span>
    </form>
  );
}
