"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import type { GlossaryItem } from "@/lib/glossary/queries";

/**
 * Kamus istilah sebuah brain: ejaan yang benar untuk nama dan istilah yang sering salah dengar. Dipakai sebagai
 * petunjuk pada transkripsi rekaman berikutnya di brain ini; rekaman yang sudah diproses tidak berubah.
 */
export function GlossaryPanel({ brainId, terms }: { brainId: string; terms: GlossaryItem[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<ReadonlySet<string>>(() => new Set());
  const heading = useRef<HTMLHeadingElement>(null);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const aliases = String(data.get("aliases") ?? "")
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean);
    setError(null);
    setPending(true);
    const response = await fetch(`/api/brains/${brainId}/glossary`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ term: String(data.get("term") ?? ""), aliases, meaning: String(data.get("meaning") ?? "") }),
    }).catch(() => null);
    setPending(false);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Istilah tidak bisa disimpan. Coba lagi.");
      return;
    }
    form.reset();
    router.refresh();
  }

  async function remove(term: GlossaryItem) {
    setError(null);
    setRemoving((current) => new Set(current).add(term.id));
    const response = await fetch(`/api/brains/${brainId}/glossary/${term.id}`, { method: "DELETE" }).catch(() => null);
    setRemoving((current) => {
      const next = new Set(current);
      next.delete(term.id);
      return next;
    });
    if (!response?.ok) {
      setError(`Istilah "${term.term}" gagal dihapus. Coba lagi.`);
      return;
    }
    router.refresh();
    // Baris yang dihapus ikut hilang bersama fokusnya; pindahkan ke judul bagian.
    heading.current?.focus();
  }

  return (
    <section aria-labelledby="kamus-istilah" className="flex flex-col gap-4">
      <div>
        <h2 id="kamus-istilah" ref={heading} tabIndex={-1} className="text-xl font-bold text-nila-pekat outline-none">
          Kamus istilah
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Nama dan istilah yang sering salah dengar. Dipakai sebagai petunjuk saat rekaman berikutnya di brain ini
          ditranskripsi. Mengoreksi transkrip juga menambah kamus Main Brain secara otomatis.
        </p>
      </div>

      {terms.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {terms.map((t) => (
            <li key={t.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <p className="font-bold text-nila-pekat">{t.term}</p>
                {t.aliases.length > 0 && (
                  <p className="text-sm text-muted-foreground">Sering terdengar: {t.aliases.join(", ")}</p>
                )}
                {t.meaning && <p className="mt-0.5 text-sm text-foreground/85">{t.meaning}</p>}
              </div>
              <Button
                variant="ghost"
                className="size-9 shrink-0 p-0"
                onClick={() => void remove(t)}
                disabled={removing.has(t.id)}
                aria-label={`Hapus istilah ${t.term}`}
              >
                {removing.has(t.id) ? <Spinner /> : <X className="size-4" aria-hidden="true" />}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={add} className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="glossary-term">Istilah</Label>
          <Input id="glossary-term" name="term" required maxLength={80} placeholder="Soedirman-Talx" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="glossary-aliases">Sering terdengar sebagai (pisahkan dengan koma)</Label>
          <Input id="glossary-aliases" name="aliases" placeholder="Sudirman Talk, Sudirman Tok" />
        </div>
        <Button type="submit" className="h-10 gap-2 px-4" disabled={pending}>
          {pending ? <Spinner /> : <Plus className="size-4" aria-hidden="true" />}
          Tambah
        </Button>
        <div className="flex flex-col gap-1.5 sm:col-span-3">
          <Label htmlFor="glossary-meaning">Arti (boleh kosong)</Label>
          <Input id="glossary-meaning" name="meaning" maxLength={200} />
        </div>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
