"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import type { AuthorizeParams } from "@/lib/oauth/protocol";

/** Tombol "Izinkan" dan "Tolak" di halaman persetujuan OAuth (docs/PLAN.md bagian 41.2). */
export function ConsentButtons({ params }: { params: AuthorizeParams }) {
  const t = useT();
  const [pending, setPending] = useState<"allow" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "allow" | "deny") {
    setPending(decision);
    setError(null);
    const response = await fetch("/api/oauth/authorize", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...params, decision }),
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { redirect?: unknown; error?: unknown } | null;
    if (!response?.ok || typeof body?.redirect !== "string") {
      setPending(null);
      setError(t(typeof body?.error === "string" ? body.error : "Persetujuan gagal dikirim. Coba lagi."));
      return;
    }
    window.location.assign(body.redirect);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3">
        <Button type="button" className="h-11 flex-1 gap-2 px-5" disabled={pending !== null} onClick={() => void decide("allow")}>
          {pending === "allow" && <Spinner />}
          {t("Izinkan")}
        </Button>
        <Button type="button" variant="outline" className="h-11 flex-1 gap-2 px-5" disabled={pending !== null} onClick={() => void decide("deny")}>
          {pending === "deny" && <Spinner />}
          {t("Tolak")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
