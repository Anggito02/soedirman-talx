"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

/** Tombol dan isian untuk membuat Private Brain per topik. */
export function BrainCreate() {
  const router = useRouter();
  const nameId = useId();
  const topicId = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const response = await fetch("/api/brains", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, topic }),
    }).catch(() => null);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Brain gagal dibuat. Coba lagi.");
      setBusy(false);
      return;
    }
    const { id } = (await response.json()) as { id: string };
    router.push(`/brain/${id}`);
  }

  if (!open) {
    return (
      <Button variant="outline" className="h-10 w-fit gap-2 bg-card px-4" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden="true" />
        Brain baru
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={nameId}>Nama brain</Label>
          <Input
            id={nameId}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
            autoFocus
            placeholder="Mis. Riset Desa"
            className="h-10 bg-card"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={topicId}>Topik (boleh kosong)</Label>
          <Input
            id={topicId}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={120}
            placeholder="Mis. Infrastruktur dan jalan desa"
            className="h-10 bg-card"
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="h-10 gap-2 px-4" disabled={busy || !name.trim()}>
          {busy && <Spinner />}
          Buat brain
        </Button>
        <Button type="button" variant="outline" className="h-10 px-4" onClick={() => setOpen(false)} disabled={busy}>
          Batal
        </Button>
      </div>
    </form>
  );
}
