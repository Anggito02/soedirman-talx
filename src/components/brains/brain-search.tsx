"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatTime } from "@/lib/pipeline/parts";
import type { BrainSearchResult } from "@/lib/search/brain-search";
import { splitHighlights } from "@/lib/search/query";
import { useT } from "@/lib/i18n/client";


function Snippet({ text }: { text: string }) {
  return (
    <>
      {splitHighlights(text).map((part, i) =>
        part.hit ? (
          <mark key={i} className="rounded bg-kunyit/35 px-0.5 text-foreground">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

/**
 * Kotak pencarian di halaman brain (Fase 3 potongan ketiga): mencari di transkrip, judul rekaman, dan konsep brain ini.
 * Hasil transkrip membuka rekaman dengan bagian yang cocok disorot.
 */
export function BrainSearch({ brainId }: { brainId: string }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<BrainSearchResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;
    const ticket = ++latest.current;
    setError(null);
    setPending(true);
    const response = await fetch(`/api/brains/${brainId}/search?q=${encodeURIComponent(q)}`, { cache: "no-store" }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as BrainSearchResult | null;
    // Hanya hasil pencarian terakhir yang ditampilkan.
    if (ticket !== latest.current) return;
    setPending(false);
    if (!response?.ok || !body) {
      setError(t("Pencarian gagal. Coba lagi."));
      return;
    }
    setResult(body);
  }

  function clear() {
    latest.current++;
    setQuery("");
    setResult(null);
    setPending(false);
    setError(null);
  }

  const empty = result && result.segments.length === 0 && result.concepts.length === 0 && result.recordings.length === 0;

  return (
    <section aria-labelledby="cari-brain" className="flex flex-col gap-4">
      <h2 id="cari-brain" className="sr-only">
        {t("Cari di brain ini")}</h2>
      <form role="search" onSubmit={(event) => void search(event)} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={200}
            placeholder={t("Cari kata di transkrip, judul, atau konsep brain ini")}
            aria-label={t("Cari di brain ini")}
            className="h-11 w-full rounded-xl border border-input bg-card pr-3 pl-9 text-[15px] focus-visible:border-nila focus-visible:ring-2 focus-visible:ring-nila/25 focus-visible:outline-none"
          />
        </div>
        <Button type="submit" className="h-11 gap-2 px-4" disabled={pending || !query.trim()}>
          {pending ? <Spinner /> : <Search className="size-4" aria-hidden="true" />}
          {t("Cari")}</Button>
        {result && (
          <Button type="button" variant="ghost" className="h-11 px-3" onClick={clear} aria-label={t("Tutup hasil pencarian")}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        )}
      </form>

      <p role="status" className="sr-only">
        {result ? t("{v0} bagian transkrip, {v1} rekaman, {v2} konsep ditemukan.", { v0: result.segments.length, v1: result.recordings.length, v2: result.concepts.length }) : ""}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {empty && (
        <p className="rounded-xl border border-dashed border-input bg-card px-5 py-4 text-sm text-muted-foreground">
          {t("Tidak ada yang cocok dengan “{kata}” di brain ini. Coba kata lain atau awalan kata, minimal 3 huruf.", { kata: result.query })}</p>
      )}

      {result && !empty && (
        <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
          {result.recordings.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-bold text-nila-pekat">{t("Rekaman")}</h3>
              <ul className="flex flex-wrap gap-2">
                {result.recordings.map((r) => (
                  <li key={r.id}>
                    <Link href={`/rekaman/${r.id}`} className="inline-block rounded-lg bg-secondary px-3 py-1.5 text-sm font-semibold text-nila hover:bg-accent">
                      {r.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.concepts.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-bold text-nila-pekat">{t("Konsep")}</h3>
              <ul className="grid gap-2 sm:grid-cols-2">
                {result.concepts.map((c) => (
                  <li key={c.name} className="rounded-lg bg-background px-3 py-2 text-sm">
                    <span className="font-bold text-nila-pekat">{c.name}</span>
                    {c.definition && <span className="text-muted-foreground">: {c.definition}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.segments.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-bold text-nila-pekat">{t("Di transkrip ({n})", { n: result.segments.length })}</h3>
              <ul className="flex flex-col divide-y divide-border">
                {result.segments.map((s) => (
                  <li key={`${s.recordingId}-${s.seq}`} className="py-2.5 first:pt-0 last:pb-0">
                    <Link
                      href={`/rekaman/${s.recordingId}?segmen=${s.seq}#segmen-${s.seq}`}
                      className="group flex flex-col gap-1 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kunyit"
                    >
                      <span className="text-xs font-semibold text-muted-foreground">
                        {t("{judul}, menit {waktu}", { judul: s.title, waktu: formatTime(s.startMs) })}
                      </span>
                      <span className="leading-relaxed text-foreground/90 group-hover:text-nila-pekat">
                        <Snippet text={s.snippet} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
