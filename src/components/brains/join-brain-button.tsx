"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import { startNavigationProgress } from "@/components/nav/navigation-progress";


/** Menerima undangan Collective Brain, lalu membuka brain-nya. */
export function JoinBrainButton({ token }: { token: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const response = await fetch("/api/invites/accept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { brainId?: string; error?: string } | null;
    if (!response?.ok || !body?.brainId) {
      setPending(false);
      setError(t(body?.error ?? "Gagal bergabung. Coba lagi."));
      return;
    }
    startNavigationProgress();
    router.push(`/brain/${body.brainId}`);
  }

  return (
    // Formulir biasa: bila ditekan sebelum JavaScript siap, server tetap menerima undangan lalu mengalihkan ke brain.
    <form method="post" action="/api/invites/accept" onSubmit={(event) => void join(event)} className="flex flex-col gap-2">
      <input type="hidden" name="token" value={token} />
      <Button type="submit" className="h-11 w-fit gap-2 px-5 text-base" disabled={pending}>
        {pending && <Spinner />}
        {t("Gabung ke brain ini")}</Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
