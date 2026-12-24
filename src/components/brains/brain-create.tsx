"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import { startNavigationProgress } from "@/components/nav/navigation-progress";


const KINDS = [
  { value: "private", title: "Private Brain", note: "Hanya untukmu, per topik." },
  { value: "collective", title: "Collective Brain", note: "Dipakai bersama tim lewat link undangan." },
] as const;

/** Tombol dan isian untuk membuat Private Brain per topik atau Collective Brain bersama tim. */
export function BrainCreate() {
  const t = useT();
  const router = useRouter();
  const nameId = useId();
  const topicId = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [type, setType] = useState<"private" | "collective">("private");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const response = await fetch("/api/brains", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, topic, type }),
    }).catch(() => null);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(t(body?.error ?? "Brain gagal dibuat. Coba lagi."));
      setBusy(false);
      return;
    }
    const { id } = (await response.json()) as { id: string };
    startNavigationProgress();
    router.push(`/brain/${id}`);
  }

  if (!open) {
    return (
      <Button variant="outline" className="h-10 w-fit gap-2 bg-card px-4" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden="true" />
        {t("Brain baru")}</Button>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-nila-pekat">{t("Jenis brain")}</legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {KINDS.map((kind) => (
            <label
              key={kind.value}
              className="flex cursor-pointer flex-col gap-0.5 rounded-xl border border-border bg-background px-4 py-3 transition-colors hover:border-nila/50 has-[:checked]:border-nila has-[:checked]:bg-secondary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kunyit"
            >
              <input
                type="radio"
                name="brain-type"
                value={kind.value}
                checked={type === kind.value}
                onChange={() => setType(kind.value)}
                className="sr-only"
              />
              <span className="font-bold text-nila-pekat">{t(kind.title)}</span>
              <span className="text-sm text-muted-foreground">{t(kind.note)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={nameId}>{t("Nama brain")}</Label>
          <Input
            id={nameId}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
            autoFocus
            placeholder={type === "collective" ? t("Mis. Tim Pendamping Desa") : t("Mis. Riset Desa")}
            className="h-10 bg-card"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={topicId}>{t("Topik (boleh kosong)")}</Label>
          <Input
            id={topicId}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={120}
            placeholder={t("Mis. Infrastruktur dan jalan desa")}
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
          {t("Buat brain")}</Button>
        <Button type="button" variant="outline" className="h-10 px-4" onClick={() => setOpen(false)} disabled={busy}>
          {t("Batal")}</Button>
      </div>
    </form>
  );
}
