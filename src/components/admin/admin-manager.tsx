"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ADMIN_PERMISSIONS, PERMISSION_LABEL } from "@/lib/admin/roles";
import type { AdminEntry } from "@/lib/admin/store";
import { useT } from "@/lib/i18n/client";

/**
 * Daftar admin dan formulir pengangkatan (docs/PLAN.md bagian 41). Mengangkat email yang sudah admin mengganti izinnya.
 */
export function AdminManager({ admins }: { admins: AdminEntry[] }) {
  const t = useT();
  const id = useId();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, confirmElement] = useConfirm();

  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "");
    setPending(true);
    setError(null);
    setNotice(null);
    const response = await fetch("/api/admin/admin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, permissions: data.getAll("permissions").map(String) }),
    }).catch(() => null);
    setPending(false);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(
        response?.status === 404
          ? t("Email itu belum pernah masuk ke Soedirman-Talx. Minta orangnya masuk sekali dulu.")
          : t(body?.error ?? "Perubahan gagal disimpan. Coba lagi."),
      );
      return;
    }
    form.reset();
    setNotice(t("Izin admin untuk {email} disimpan.", { email }));
    router.refresh();
  }

  async function revoke(admin: AdminEntry) {
    if (!(await confirm(t("Cabut peran admin {nama}?", { nama: admin.name }), { confirmLabel: t("Cabut"), destructive: true }))) return;
    setRemoving(admin.userId);
    setError(null);
    const response = await fetch(`/api/admin/admin/${encodeURIComponent(admin.userId)}`, { method: "DELETE" }).catch(() => null);
    setRemoving(null);
    if (!response?.ok) return setError(t("Perubahan gagal disimpan. Coba lagi."));
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {confirmElement}
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {admins.map((admin) => (
          <li key={admin.userId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0">
              <p className="font-bold text-nila-pekat">{admin.name}</p>
              <p className="break-all text-sm text-muted-foreground">{admin.email ?? t("Email tidak diketahui")}</p>
              <p className="mt-1 text-sm">
                {admin.level === "superadmin"
                  ? t("Superadmin: semua bagian")
                  : t("Admin: {bidang}", { bidang: admin.permissions.map((p) => t(PERMISSION_LABEL[p])).join(", ") })}
              </p>
            </div>
            {admin.level === "admin" && (
              <Button type="button" variant="outline" className="h-9 gap-2 px-3" disabled={removing !== null} onClick={() => void revoke(admin)}>
                {removing === admin.userId && <Spinner className="size-4" />}
                {t("Cabut")}
              </Button>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={grant} className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5">
        <p className="font-bold text-nila-pekat">{t("Angkat atau ubah admin")}</p>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-email`} className="text-sm font-semibold">
            {t("Email")}
          </label>
          <Input id={`${id}-email`} name="email" type="email" required maxLength={320} autoComplete="off" />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold">{t("Bidang yang boleh dikelola")}</legend>
          {ADMIN_PERMISSIONS.map((permission) => (
            <label key={permission} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="permissions" value={permission} className="size-4" />
              {t(PERMISSION_LABEL[permission])}
            </label>
          ))}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm font-medium text-nila-pekat">
            {notice}
          </p>
        )}
        <div>
          <Button type="submit" className="h-10 gap-2 px-4" disabled={pending}>
            {pending && <Spinner />}
            {t("Simpan admin")}
          </Button>
        </div>
      </form>
    </div>
  );
}
