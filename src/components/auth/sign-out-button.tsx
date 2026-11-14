"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getAuthClient } from "@/lib/auth/client";

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setPending(true);
    setFailed(false);
    try {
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
        {pending ? "Keluar…" : "Keluar"}
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Gagal keluar. Coba lagi.
        </p>
      )}
    </div>
  );
}
