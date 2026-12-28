"use client";

import { Headphones, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { formatDuration } from "@/lib/recordings/format";
import type { SpeakerLine } from "@/lib/recordings/queries";
import { speakerColor, speakerName } from "@/lib/recordings/speakers";
import { TimeButton, usePlayer, type TimeRange } from "./player";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";


export interface SpeakerItem {
  teks: string;
  ms: number | null;
}

export interface SpeakerCard {
  /** Pembicara pertama; kartu bisa memuat beberapa label yang diberi nama sama. */
  speaker: number;
  speakers: number[];
  name: string | null;
  /** Usulan nama dari AI bila orang itu memperkenalkan diri dan pengguna belum memberi nama (bagian 43). */
  suggestedName: string | null;
  /** Nama tampilan: nama dari pengguna atau "Pembicara N". */
  label: string;
  ranges: TimeRange[];
  spokenMs: number;
  segmentCount: number;
  summary: { pokok: SpeakerItem[]; kekhawatiran: SpeakerItem[]; usulan: SpeakerItem[]; pertanyaan: SpeakerItem[] } | null;
}

/** Untuk label bawaan "Pembicara N" (tanpa nama dari pengguna). */
const NO_NAMES: ReadonlyMap<number, string> = new Map();

const GROUPS = [
  { key: "pokok", label: "Yang disampaikan" },
  { key: "kekhawatiran", label: "Kekhawatiran" },
  { key: "usulan", label: "Usulan" },
  { key: "pertanyaan", label: "Pertanyaan" },
] as const;

function RenameForm({
  card,
  initial,
  error,
  onSave,
  onCancel,
}: {
  card: SpeakerCard;
  initial: string;
  error: string | null;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const inputId = useId();
  const [name, setName] = useState(initial);

  function save(event: FormEvent) {
    event.preventDefault();
    onSave(name);
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <label htmlFor={inputId} className="text-sm font-semibold text-nila-pekat">
        {t("Nama untuk {nama}", { nama: card.speakers.map((n) => speakerName(NO_NAMES, n, t)).join(", ") })}
      </label>
      <div className="flex gap-2">
        <Input
          id={inputId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder={t("Misalnya Pak Kades")}
          autoFocus
          className="h-10"
        />
        <Button type="submit" className="h-10 shrink-0 px-4">
          {t("Simpan")}</Button>
        <Button type="button" variant="outline" className="h-10 shrink-0 px-3" onClick={onCancel}>
          {t("Batal")}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("Kosongkan untuk kembali ke {nama}.", { nama: speakerName(NO_NAMES, card.speaker, t) })}</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

function Card({
  recordingId,
  card,
  summarizing,
  awaitingSummary,
  editable,
}: {
  recordingId: string;
  card: SpeakerCard;
  summarizing: boolean;
  awaitingSummary: boolean;
  editable: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const player = usePlayer();
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Nama yang baru disimpan tampil seketika; berlaku selama data server masih sama dengan saat disimpan.
  const [optimistic, setOptimistic] = useState<{ base: string | null; name: string | null } | null>(null);
  const pending = optimistic && optimistic.base === card.name ? optimistic : null;
  const shownName = pending ? pending.name : card.name;
  const label = shownName ?? speakerName(NO_NAMES, card.speaker, t);

  async function save(typed: string) {
    const name = typed.trim() || null;
    setError(null);
    setRenaming(false);
    setOptimistic({ base: card.name, name });
    try {
      for (const speaker of card.speakers) {
        const response = await fetch(`/api/recordings/${recordingId}/speakers/${speaker}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: typed }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(t(body?.error ?? "Nama gagal disimpan. Coba lagi."));
        }
      }
      router.refresh();
    } catch (cause) {
      // Kembalikan ke nama lama dan buka lagi isian dengan yang tadi diketik.
      setOptimistic(null);
      setDraft(typed);
      setError(cause instanceof Error ? cause.message : t("Nama gagal disimpan."));
      setRenaming(true);
    }
  }
  const color = speakerColor(card.speaker);
  const groups = card.summary ? GROUPS.filter((g) => card.summary![g.key].length > 0) : [];
  const listening = player?.onlyLabel === label;

  return (
    <article
      className="flex flex-col gap-4 rounded-xl border border-border bg-card px-5 py-5"
      style={{ borderLeftColor: color, borderLeftWidth: 4 }}
      aria-label={label}
    >
      {renaming ? (
        <RenameForm card={card} initial={draft} error={error} onSave={save} onCancel={() => setRenaming(false)} />
      ) : (
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-lg font-bold text-nila-pekat">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
              <span className="truncate">{label}</span>
            </h3>
            <p className="text-sm text-muted-foreground">
              {t("Bicara sekitar {durasi}", { durasi: formatDuration(card.spokenMs, t) })}
              {shownName ? t(", {v0} di transkrip", { v0: card.speakers.map((n) => speakerName(NO_NAMES, n, t)).join(t(" dan ")) }) : ""}.
            </p>
          </div>
          {editable && (
          <button
            type="button"
            onClick={() => {
              setDraft(shownName ?? "");
              setError(null);
              setRenaming(true);
            }}
            className="tap inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            {shownName ? t("Ganti nama") : t("Beri nama")}
          </button>
          )}
        </header>
      )}

      {!renaming && !shownName && card.suggestedName && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-secondary px-3 py-2 text-sm">
          <span>
            {t("Dari perkenalannya, kemungkinan {nama}.", { nama: card.suggestedName })}
          </span>
          {editable && (
            <Button type="button" variant="outline" className="h-9 bg-card px-3" onClick={() => void save(card.suggestedName ?? "")}>
              {t("Pakai nama ini")}
            </Button>
          )}
        </div>
      )}

      {player && card.ranges.length > 0 && (
        <Button
          variant="outline"
          className="h-10 w-fit gap-2 bg-card px-4"
          onClick={() => player.playOnly(card.ranges, label)}
          aria-pressed={listening}
        >
          <Headphones className="size-4" aria-hidden="true" />
          {listening ? t("Sedang diputar") : t("Dengar ucapannya saja")}
        </Button>
      )}

      {groups.length > 0 ? (
        <div className="flex flex-col gap-4">
          {groups.map((group) => (
            <div key={group.key}>
              <h4 className="text-sm font-bold text-muted-foreground">{t(group.label)}</h4>
              <ul className="mt-2 flex flex-col gap-2">
                {card.summary![group.key].map((item, i) => (
                  <li key={i} className="flex gap-3 text-[15px] leading-snug">
                    {item.ms !== null && <TimeButton ms={item.ms} className="mt-0.5 h-fit shrink-0" />}
                    <span>{item.teks}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {awaitingSummary
            ? t("Ringkasan pembicara disusun bersama summary.")
            : summarizing
              ? t("Ringkasan pembicara ini sedang disusun.")
              : t("Ucapannya terlalu sedikit untuk dirangkum.")}
        </p>
      )}
    </article>
  );
}

function Intro({ editable, splitAcrossFiles }: { editable: boolean; splitAcrossFiles: boolean }) {
  const t = useT();
  return (
    <p className="text-sm text-muted-foreground">
      {t("Pembicara dikenali otomatis dari suaranya.")}{editable && t(" Beri nama supaya transkrip dan ringkasan memakai nama itu.")}
      {editable &&
        splitAcrossFiles &&
        t(" Rekaman ini terdiri dari beberapa potongan yang dikenali terpisah, jadi orang yang sama bisa muncul lebih dari sekali; beri nama yang sama untuk menyatukannya.")}
    </p>
  );
}

/**
 * Tab Pembicara (docs/PLAN.md bagian 40): daftar pembicara dengan lama bicaranya. Pembicara yang dipilih tampil dengan
 * kartunya (ringkasan, ganti nama, dengar ucapannya saja) dan semua ucapannya.
 */
export function SpeakerTab({
  recordingId,
  cards,
  summarizing,
  awaitingSummary,
  splitAcrossFiles,
  editable,
}: {
  recordingId: string;
  cards: SpeakerCard[];
  summarizing: boolean;
  awaitingSummary: boolean;
  splitAcrossFiles: boolean;
  editable: boolean;
}) {
  const t = useT();
  const [picked, setPicked] = useState(cards[0]?.speaker ?? null);
  // Pembicara yang disatukan lewat nama sama berbagi satu kartu; cari kartu yang memuat label terpilih.
  const card = cards.find((c) => picked !== null && c.speakers.includes(picked)) ?? cards[0];
  const total = cards.reduce((sum, c) => sum + c.spokenMs, 0);
  if (!card) return null;
  return (
    <div className="flex flex-col gap-6">
      <Intro editable={editable} splitAcrossFiles={splitAcrossFiles} />
      <ul aria-label={t("Daftar pembicara")} className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {cards.map((c) => {
          const share = total > 0 ? Math.round((c.spokenMs / total) * 100) : 0;
          const selected = c.speaker === card.speaker;
          return (
            <li key={c.speaker}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => setPicked(c.speaker)}
                className={cn("tap flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-secondary", selected && "bg-accent/50")}
              >
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: speakerColor(c.speaker) }} />
                <span className="min-w-0 flex-1 truncate font-semibold text-nila-pekat">{c.label}</span>
                <span className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-secondary sm:block" aria-hidden="true">
                  <span className="block h-full rounded-full" style={{ width: `${share}%`, backgroundColor: speakerColor(c.speaker) }} />
                </span>
                <span className="shrink-0 text-right text-sm tabular-nums text-muted-foreground sm:w-40">
                  {formatDuration(c.spokenMs, t)} <span className="text-xs">({share}%)</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Card
        key={card.speaker}
        recordingId={recordingId}
        card={card}
        summarizing={summarizing}
        awaitingSummary={awaitingSummary}
        editable={editable}
      />
      <SpeakerLines key={`ucapan-${card.speakers.join(",")}`} recordingId={recordingId} speakers={card.speakers} label={card.label} />
    </div>
  );
}

type LinesState = { kind: "loading" } | { kind: "error" } | { kind: "done"; lines: SpeakerLine[] };

/**
 * Ucapan pembicara terpilih. Dimuat saat bagian ini terlihat, dan dimuat lagi setiap kali tab Pembicara dibuka
 * kembali, supaya koreksi transkrip ikut tampil.
 */
function SpeakerLines({ recordingId, speakers, label }: { recordingId: string; speakers: number[]; label: string }) {
  const t = useT();
  const [state, setState] = useState<LinesState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [visible, setVisible] = useState(false);
  const section = useRef<HTMLElement>(null);
  const speakerKey = speakers.join(",");

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    // Batas pengamatan yang sangat lebar: hanya panel tersembunyi (tab lain terbuka) yang dianggap tidak terlihat, bukan
    // bagian yang sekadar tergulir keluar layar.
    const observer = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? false), { rootMargin: "100000px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const load = async (speaker: string): Promise<SpeakerLine[]> => {
      const response = await fetch(`/api/recordings/${recordingId}/speakers/${speaker}`, { signal: controller.signal });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as { lines?: unknown };
      if (!Array.isArray(body.lines)) throw new Error("isi");
      return body.lines as SpeakerLine[];
    };
    Promise.all(speakerKey.split(",").map(load))
      .then((parts) => setState({ kind: "done", lines: parts.flat().sort((a, b) => a.seq - b.seq) }))
      .catch(() => {
        if (!controller.signal.aborted) setState({ kind: "error" });
      });
    return () => controller.abort();
  }, [visible, attempt, recordingId, speakerKey]);

  return (
    <section ref={section} aria-labelledby="ucapan-pembicara" aria-busy={state.kind === "loading"} className="flex flex-col gap-3">
      <h3 id="ucapan-pembicara" className="text-base font-bold text-nila-pekat">
        {t("Ucapan {nama}", { nama: label })}{" "}
        {state.kind === "done" && <span className="font-semibold text-muted-foreground">({state.lines.length})</span>}
      </h3>
      {state.kind === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          {t("Memuat ucapan…")}
        </p>
      )}
      {state.kind === "error" && (
        <p className="flex flex-wrap items-center gap-3 text-sm text-destructive" role="alert">
          {t("Ucapan tidak bisa dimuat.")}
          <Button
            type="button"
            variant="outline"
            className="h-8 px-3"
            onClick={() => {
              setState({ kind: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            {t("Coba lagi")}
          </Button>
        </p>
      )}
      {state.kind === "done" && (
        <ol className="flex flex-col gap-2.5 rounded-xl border border-border bg-card px-5 py-4">
          {state.lines.map((line) => (
            <li key={line.seq} className="flex gap-3 text-[15px] leading-relaxed [contain-intrinsic-size:auto_3rem] [content-visibility:auto]">
              <TimeButton ms={line.startMs} className="mt-0.5 h-fit shrink-0" />
              <span>{line.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
