"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Logo } from "@/components/brand/logo";
import { LinkPending } from "@/components/nav/link-pending";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { getAuthClient } from "@/lib/auth/client";
import { useT } from "@/lib/i18n/client";


const copy = {
  masuk: {
    title: "Masuk ke akunmu",
    description: "Lanjutkan ke rekaman dan brain kamu.",
    submit: "Masuk",
    pending: "Sedang masuk…",
    otherPrompt: "Belum punya akun?",
    otherLabel: "Buat akun",
    otherHref: "/daftar",
  },
  daftar: {
    title: "Buat akun",
    description: "Akun baru langsung mendapat Main Brain dan workspace sendiri.",
    submit: "Buat akun",
    pending: "Membuat akun…",
    otherPrompt: "Sudah punya akun?",
    otherLabel: "Masuk",
    otherHref: "/masuk",
  },
} as const;

/** Pesan galat Neon Auth berbahasa Inggris; yang umum diterjemahkan, sisanya ditampilkan apa adanya. */
function explain(message: string | undefined): string {
  const text = message ?? "";
  if (/invalid email or password/i.test(text)) return "Email atau password salah.";
  if (/already exists/i.test(text)) return "Email ini sudah terdaftar. Coba masuk.";
  if (/password.*(short|least)/i.test(text)) return "Password terlalu pendek. Pakai minimal 8 karakter.";
  if (/not verified/i.test(text)) return "Email belum diverifikasi. Periksa kotak masuk email kamu.";
  return text || "Terjadi kesalahan. Coba lagi.";
}

const field = "h-11 bg-card px-3.5 text-[15px]";

export function AuthForm({ mode, next = null }: { mode: "masuk" | "daftar"; next?: string | null }) {
  const t = useT();
  const text = copy[mode];
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "").trim();
    if (mode === "daftar" && !name) {
      setError(t("Nama tidak boleh kosong."));
      return;
    }
    setError(null);
    setPending(true);
    try {
      const result =
        mode === "daftar"
          ? await (await getAuthClient()).signUp.email({ email, password, name })
          : await (await getAuthClient()).signIn.email({ email, password });
      if (result.error) {
        setError(t(explain(result.error.message)));
        setPending(false);
        return;
      }
      // Muat ulang penuh supaya server membaca sesi yang baru. Tombol tetap nonaktif
      // sampai halaman berganti supaya formulir tidak terkirim dua kali.
      // Bahasa pilihan akun ikut ke perangkat ini (atau bahasa perangkat ini disimpan bila akun belum memilih).
      await fetch("/api/pengaturan/bahasa", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
      window.location.assign(next ?? "/beranda");
    } catch (cause) {
      // Klien Neon Auth melempar galat untuk balasan seperti 401 (sandi salah); hanya
      // kegagalan jaringan (TypeError dari fetch) yang berarti server tidak terjangkau.
      const message = cause instanceof Error && !(cause instanceof TypeError) ? cause.message : "";
      setError(message ? t(explain(message)) : t("Tidak bisa terhubung ke server. Periksa koneksi lalu coba lagi."));
      setPending(false);
    }
  }

  return (
    <div className="w-full max-w-[25rem]">
      <Link href="/" className="inline-block lg:hidden" aria-label={t("Soedirman-Talx, halaman depan")}>
        <Logo />
      </Link>
      <h1 className="mt-8 text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat lg:mt-0">{t(text.title)}</h1>
      <p className="mt-2 text-muted-foreground">{t(text.description)}</p>

      <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-5">
        {mode === "daftar" && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">{t("Nama")}</Label>
            <Input id="name" name="name" autoComplete="name" required className={field} />
          </div>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">{t("Email")}</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required className={field} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">{t("Password")}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "daftar" ? "new-password" : "current-password"}
            minLength={8}
            required
            aria-describedby={mode === "daftar" ? "password-hint" : undefined}
            className={field}
          />
          {mode === "daftar" && (
            <p id="password-hint" className="text-sm text-muted-foreground">
              {t("Minimal 8 karakter.")}</p>
          )}
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-sm font-medium text-destructive"
          >
            {error}
          </p>
        )}
        <Button type="submit" className="mt-1 h-12 w-full gap-2 text-base" disabled={pending}>
          {pending && <Spinner className="size-5" />}
          {pending ? t(text.pending) : t(text.submit)}
        </Button>
        <p className="sr-only" aria-live="polite">
          {pending ? t(text.pending) : ""}
        </p>
      </form>

      <p className="mt-6 text-sm text-muted-foreground">
        {t(text.otherPrompt)}{" "}
        <Link
          href={next ? `${text.otherHref}?next=${encodeURIComponent(next)}` : text.otherHref}
          className="inline-flex items-center gap-1.5 font-bold text-nila underline decoration-kunyit decoration-2 underline-offset-4"
        >
          <LinkPending>{t(text.otherLabel)}</LinkPending>
        </Link>
      </p>
    </div>
  );
}
