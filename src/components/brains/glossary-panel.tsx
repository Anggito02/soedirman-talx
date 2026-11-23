"use client";

import { BookOpen, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import type { GlossaryItem } from "@/lib/glossary/queries";
import { useT } from "@/lib/i18n/client";


/**
 * Kamus istilah sebuah brain: ejaan yang benar untuk nama dan istilah yang sering salah dengar. Dipakai sebagai
 * petunjuk pada transkripsi rekaman berikutnya di brain ini; rekaman yang sudah diproses tidak berubah.
 */
export function GlossaryPanel({
  brainId,
  terms,
  editable = true,
}: {
  brainId: string;
  terms: GlossaryItem[];
  /** Pembaca Collective Brain melihat kamus, tetapi tidak mengubahnya. */
  editable?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<ReadonlySet<string>>(() => new Set());
  const heading = useRef<HTMLHeadingElement>(null);
  const termInput = useRef<HTMLInputElement>(null);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const aliases = [
      ...new Set(
        String(data.get("aliases") ?? "")
          .split(",")
          .map((a) => a.trim())
          .filter(Boolean),
      ),
    ];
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
      setError(t(body?.error ?? "Istilah tidak bisa disimpan. Coba lagi."));
      return;
    }
    form.reset();
    termInput.current?.focus();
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
      setError(t("Istilah \"{v0}\" gagal dihapus. Coba lagi.", { v0: term.term }));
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
          {t("Kamus istilah")}{" "}
          {terms.length > 0 && <span className="text-base font-semibold text-muted-foreground">({terms.length})</span>}
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {t("Nama dan istilah yang sering salah dengar, dipakai sebagai petunjuk saat rekaman berikutnya di brain ini ditranskripsi. Mengoreksi transkrip juga menambah kamus Main Brain secara otomatis.")}</p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {editable && (
        <form onSubmit={add} className="flex flex-col gap-4 px-5 py-5 sm:px-6">
          <p className="font-bold text-nila-pekat">{t("Tambah istilah")}</p>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="glossary-term">{t("Ejaan yang benar")}</Label>
              <Input ref={termInput} className="h-10" id="glossary-term" name="term" required maxLength={80} placeholder={t("Soedirman-Talx")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="glossary-aliases">{t("Sering terdengar sebagai")}</Label>
              <Input
                className="h-10"
                id="glossary-aliases"
                name="aliases"
                aria-describedby="glossary-aliases-hint"
                placeholder={t("Sudirman Talk, Sudirman Tok")}
              />
              <p id="glossary-aliases-hint" className="text-xs text-muted-foreground">
                {t("Pisahkan dengan koma. Boleh kosong.")}</p>
            </div>
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label htmlFor="glossary-meaning">{t("Arti")}</Label>
              <Input className="h-10" id="glossary-meaning" name="meaning" maxLength={200} aria-describedby="glossary-meaning-hint" />
              <p id="glossary-meaning-hint" className="text-xs text-muted-foreground">
                {t("Penjelasan singkat untuk dibaca sendiri. Boleh kosong.")}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
            {error && (
              <p role="alert" className="text-sm text-destructive sm:mr-auto">
                {error}
              </p>
            )}
            <Button type="submit" className="h-10 w-fit gap-2 px-5" disabled={pending}>
              {pending ? <Spinner /> : <Plus className="size-4" aria-hidden="true" />}
              {t("Tambah ke kamus")}</Button>
          </div>
        </form>
        )}

        {terms.length === 0 ? (
          <div className="flex items-center gap-3 border-t border-border bg-background/60 px-5 py-5 text-sm text-muted-foreground first:border-t-0 sm:px-6">
            <BookOpen className="size-5 shrink-0 text-nila/60" aria-hidden="true" />
            {t("Belum ada istilah. Tambahkan nama orang, tempat, atau singkatan yang sering muncul di rekaman.")}</div>
        ) : (
          <ul className="grid gap-2.5 border-t border-border bg-background/60 p-4 first:border-t-0 sm:grid-cols-2 sm:p-5">
            {terms.map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <p className="font-bold break-words text-nila-pekat">{item.term}</p>
                  {item.aliases.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{t("Terdengar:")}</span>
                      {item.aliases.map((alias, i) => (
                        <span key={`${alias}-${i}`} className="rounded-md bg-secondary px-1.5 py-0.5 text-secondary-foreground">
                          {alias}
                        </span>
                      ))}
                    </div>
                  )}
                  {item.meaning && <p className="text-sm leading-relaxed text-foreground/80">{item.meaning}</p>}
                </div>
                {editable && (
                <Button
                  variant="ghost"
                  className="size-8 shrink-0 p-0 text-muted-foreground hover:text-destructive"
                  onClick={() => void remove(item)}
                  disabled={removing.has(item.id)}
                  aria-label={t("Hapus istilah {v0}", { v0: item.term })}
                >
                  {removing.has(item.id) ? <Spinner /> : <X className="size-4" aria-hidden="true" />}
                </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
