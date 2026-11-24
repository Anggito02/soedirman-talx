"use client";

import { Check, Download, EllipsisVertical, Share, SquarePlus } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { markInstalled, promptInstall, rememberInstallPrompt, useInstallState, type InstallPromptEvent } from "@/lib/pwa/install";

/** Dipasang sekali di layout akar: menangkap event pasang dari browser sebelum halaman Pengaturan dibuka. */
export function InstallPromptListener() {
  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      rememberInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", markInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", markInstalled);
    };
  }, []);
  return null;
}

/** Bagian "Aplikasi di HP" di Pengaturan: tombol pasang, atau petunjuk untuk iPhone dan browser lain. */
export function InstallApp() {
  const t = useT();
  const state = useInstallState();
  const [busy, setBusy] = useState(false);

  if (state === "unknown") return null;
  if (state === "installed") {
    return (
      <p className="flex items-center gap-2 text-sm font-semibold text-daun">
        <Check className="size-4" aria-hidden="true" />
        {t("Sudah terpasang di perangkat ini.")}
      </p>
    );
  }
  if (state === "prompt") {
    return (
      <Button
        className="h-11 w-fit gap-2 px-5"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await promptInstall();
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download className="size-4" aria-hidden="true" />
        {t("Pasang aplikasi")}
      </Button>
    );
  }
  if (state === "ios") {
    return (
      <ol className="flex flex-col gap-2.5 text-[15px] leading-snug">
        <li className="flex items-start gap-3">
          <Share className="mt-0.5 size-4 shrink-0 text-nila" aria-hidden="true" />
          <span>{t("Di Safari, ketuk tombol Bagikan (kotak dengan panah ke atas).")}</span>
        </li>
        <li className="flex items-start gap-3">
          <SquarePlus className="mt-0.5 size-4 shrink-0 text-nila" aria-hidden="true" />
          <span>{t("Pilih “Tambahkan ke Layar Utama”, lalu ketuk Tambah.")}</span>
        </li>
      </ol>
    );
  }
  if (state === "android") {
    return (
      <ol className="flex flex-col gap-2.5 text-[15px] leading-snug">
        <li className="flex items-start gap-3">
          <EllipsisVertical className="mt-0.5 size-4 shrink-0 text-nila" aria-hidden="true" />
          <span>{t("Di Chrome, ketuk menu ⋮ di pojok kanan atas.")}</span>
        </li>
        <li className="flex items-start gap-3">
          <SquarePlus className="mt-0.5 size-4 shrink-0 text-nila" aria-hidden="true" />
          <span>{t("Pilih “Instal aplikasi” atau “Tambahkan ke layar utama”.")}</span>
        </li>
      </ol>
    );
  }
  return (
    <p className="text-sm leading-relaxed text-muted-foreground">
      {t("Buka Soedirman-Talx di Chrome (Android) atau Safari (iPhone), lalu pilih “Tambahkan ke layar utama” dari menu browser.")}
    </p>
  );
}
