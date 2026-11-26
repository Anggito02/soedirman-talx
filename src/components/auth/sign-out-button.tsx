"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { getAuthClient } from "@/lib/auth/client";
import { useT } from "@/lib/i18n/client";
import { forgetOfflinePages } from "@/lib/pwa/offline";


export function SignOutButton() {
  const t = useT();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setPending(true);
    setFailed(false);
    try {
      // Simpanan halaman untuk dibaca offline berisi data pribadi, jadi dihapus sebelum keluar (bagian 25).
      await forgetOfflinePages();
      const result = await (await getAuthClient()).signOut();
      if (result.error) throw new Error(result.error.message);
      // Hanya beralih setelah sesi benar-benar berakhir; kalau tidak, /masuk akan
      // mengembalikan pengguna ke beranda dan ia mengira sudah keluar.
      window.location.assign("/masuk");
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="outline" className="h-10 bg-card px-4 text-sm" onClick={signOut} disabled={pending}>
        {pending && <Spinner />}
        {pending ? t("Keluar…") : t("Keluar")}
      </Button>
      <p className="sr-only" aria-live="polite">
        {pending ? t("Sedang keluar") : ""}
      </p>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("Gagal keluar. Coba lagi.")}</p>
      )}
    </div>
  );
}
