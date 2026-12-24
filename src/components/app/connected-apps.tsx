"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Spinner } from "@/components/ui/spinner";
import { SCOPE_LABEL, type ApiScope } from "@/lib/admin/roles";
import { useT } from "@/lib/i18n/client";
import type { ConnectedApp } from "@/lib/oauth/store";
import { formatDate } from "@/lib/recordings/format";

/** Pengaturan → "Aplikasi terhubung" (docs/PLAN.md bagian 41.2): aplikasi yang diberi izin, dan pencabutannya. */
export function ConnectedApps({ initial }: { initial: ConnectedApp[] }) {
  const t = useT();
  const [apps, setApps] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, confirmElement] = useConfirm();

  async function revoke(app: ConnectedApp) {
    if (!(await confirm(t("Cabut izin {nama}? Aplikasi itu langsung tidak bisa lagi merekam atau membaca intisari atas namamu.", { nama: app.name }), { confirmLabel: t("Cabut izin"), destructive: true }))) return;
    setBusy(app.clientId);
    setError(null);
    const response = await fetch(`/api/pengaturan/aplikasi/${app.clientId}`, { method: "DELETE" }).catch(() => null);
    setBusy(null);
    if (!response?.ok && response?.status !== 404) return setError(t("Izin gagal dicabut. Coba lagi."));
    setApps((list) => list.filter((a) => a.clientId !== app.clientId));
  }

  if (apps.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("Belum ada aplikasi lain yang terhubung ke akunmu.")}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {confirmElement}
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-background">
        {apps.map((app) => (
          <li key={app.clientId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="font-bold text-nila-pekat">{app.name}</p>
              <p className="text-sm text-muted-foreground">
                {app.scopes.map((s) => (s in SCOPE_LABEL ? t(SCOPE_LABEL[s as ApiScope]) : s)).join(", ")}
              </p>
              <p className="text-xs text-muted-foreground">{t("Terhubung sejak {tanggal}", { tanggal: formatDate(app.connectedAt, t) })}</p>
            </div>
            <Button type="button" variant="outline" className="h-9 gap-2 px-3" disabled={busy !== null} onClick={() => void revoke(app)}>
              {busy === app.clientId && <Spinner className="size-4" />}
              {t("Cabut izin")}
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
