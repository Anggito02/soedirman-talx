"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** Menerima undangan Collective Brain, lalu membuka brain-nya. */
export function JoinBrainButton({ token }: { token: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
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
      setError(body?.error ?? "Gagal bergabung. Coba lagi.");
      return;
    }
    router.push(`/brain/${body.brainId}`);
  }

  return (
    <div className="flex flex-col gap-2">
      <Button className="h-11 w-fit gap-2 px-5 text-base" onClick={() => void join()} disabled={pending}>
        {pending && <Spinner />}
        Gabung ke brain ini
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
