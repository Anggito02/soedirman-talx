"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAuthClient } from "@/lib/auth/client";

const copy = {
  masuk: {
    title: "Masuk",
    description: "Masuk untuk melihat rekaman dan brain kamu.",
    submit: "Masuk",
    pending: "Sedang masuk…",
    otherPrompt: "Belum punya akun?",
    otherLabel: "Daftar",
    otherHref: "/daftar",
  },
  daftar: {
    title: "Buat akun",
    description: "Akun baru langsung mendapat Main Brain dan workspace sendiri.",
    submit: "Daftar",
    pending: "Membuat akun…",
    otherPrompt: "Sudah punya akun?",
    otherLabel: "Masuk",
    otherHref: "/masuk",
  },
} as const;

/** Pesan galat Neon Auth berbahasa Inggris; yang umum diterjemahkan, sisanya ditampilkan apa adanya. */
function explain(message: string | undefined): string {
  const text = message ?? "";
  if (/invalid email or password/i.test(text)) return "Email atau kata sandi salah.";
  if (/already exists/i.test(text)) return "Email ini sudah terdaftar. Coba masuk.";
  if (/password.*(short|least)/i.test(text)) return "Kata sandi terlalu pendek. Pakai minimal 8 karakter.";
  if (/not verified/i.test(text)) return "Email belum diverifikasi. Periksa kotak masuk email kamu.";
  return text || "Terjadi kesalahan. Coba lagi.";
}

export function AuthForm({ mode }: { mode: "masuk" | "daftar" }) {
  const t = copy[mode];
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "").trim();
    if (mode === "daftar" && !name) {
      setError("Nama tidak boleh kosong.");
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
        setError(explain(result.error.message));
        setPending(false);
        return;
      }
      // Muat ulang penuh supaya server membaca sesi yang baru. Tombol tetap nonaktif
      // sampai halaman berganti supaya formulir tidak terkirim dua kali.
      window.location.assign("/beranda");
    } catch (cause) {
      // Klien Neon Auth melempar galat untuk balasan seperti 401 (sandi salah); hanya
      // kegagalan jaringan (TypeError dari fetch) yang berarti server tidak terjangkau.
      const message = cause instanceof Error && !(cause instanceof TypeError) ? cause.message : "";
      setError(message ? explain(message) : "Tidak bisa terhubung ke server. Periksa koneksi lalu coba lagi.");
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle>{t.title}</CardTitle>
          <CardDescription>{t.description}</CardDescription>
        </CardHeader>
        <form onSubmit={onSubmit}>
          <CardContent className="flex flex-col gap-4">
            {mode === "daftar" && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="name">Nama</Label>
                <Input id="name" name="name" autoComplete="name" required />
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Kata sandi</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={mode === "daftar" ? "new-password" : "current-password"}
                minLength={8}
                required
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </CardContent>
          <CardFooter className="mt-4 flex flex-col gap-3">
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? t.pending : t.submit}
            </Button>
            <p className="text-sm text-muted-foreground">
              {t.otherPrompt}{" "}
              <Link href={t.otherHref} className="font-medium text-foreground underline underline-offset-4">
                {t.otherLabel}
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}
