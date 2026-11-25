"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";


interface Props {
  brainId: string;
  name: string;
  topic: string | null;
  description: string | null;
}

/** Mengubah nama, topik, dan deskripsi brain. Menghapus brain ada di Zona berbahaya (docs/PLAN.md bagian 32). */
export function BrainSettings({ brainId, name, topic, description }: Props) {
  const t = useT();
  const router = useRouter();
  const ids = { name: useId(), topic: useId(), description: useId() };
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState({ name, topic: topic ?? "", description: description ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/brains/${brainId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    }).catch(() => null);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(t(body?.error ?? "Perubahan gagal disimpan. Coba lagi."));
      setBusy(false);
      return;
    }
    setBusy(false);
    setEditing(false);
    router.refresh();
  }

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" className="h-11 gap-2 bg-card px-3 text-sm sm:h-9" onClick={() => setEditing(true)}>
          <Pencil className="size-3.5" aria-hidden="true" />
          {t("Ubah")}</Button>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.name}>{t("Nama brain")}</Label>
          <Input
            id={ids.name}
            value={values.name}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
            maxLength={60}
            required
            autoFocus
            className="h-10 bg-card"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.topic}>{t("Topik")}</Label>
          <Input
            id={ids.topic}
            value={values.topic}
            onChange={(e) => setValues({ ...values, topic: e.target.value })}
            maxLength={120}
            className="h-10 bg-card"
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.description}>{t("Deskripsi")}</Label>
        <textarea
          id={ids.description}
          value={values.description}
          onChange={(e) => setValues({ ...values, description: e.target.value })}
          maxLength={500}
          rows={3}
          className="w-full rounded-lg border border-input bg-card px-3 py-2 text-[15px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="h-10 gap-2 px-4" disabled={busy || !values.name.trim()}>
          {busy && <Spinner />}
          {t("Simpan")}</Button>
        <Button type="button" variant="outline" className="h-10 px-4" onClick={() => setEditing(false)} disabled={busy}>
          {t("Batal")}</Button>
      </div>
    </form>
  );
}
