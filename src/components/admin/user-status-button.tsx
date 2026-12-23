"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";

/** Menonaktifkan atau mengaktifkan akun dari halaman admin (docs/PLAN.md bagian 41). */
export function UserStatusButton({ userId, name, disabled }: { userId: string; name: string; disabled: boolean }) {
  const t = useT();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, confirmElement] = useConfirm();

  async function change() {
    const next = !disabled;
    if (
      next &&
      !(await confirm(t("Nonaktifkan akun {nama}? Pengguna ini tidak bisa membuka data apa pun sampai diaktifkan lagi. Link berbagi yang sudah dibuatnya tetap terbuka.", { nama: name }), {
        confirmLabel: t("Nonaktifkan"),
        destructive: true,
      }))
    ) {
      return;
    }
    setPending(true);
    setError(null);
    const response = await fetch(`/api/admin/pengguna/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ disabled: next }),
    }).catch(() => null);
    setPending(false);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(t(body?.error ?? "Perubahan gagal disimpan. Coba lagi."));
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {confirmElement}
      <Button type="button" variant="outline" className="h-9 gap-2 px-3" disabled={pending} onClick={() => void change()}>
        {pending && <Spinner className="size-4" />}
        {disabled ? t("Aktifkan") : t("Nonaktifkan")}
      </Button>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
