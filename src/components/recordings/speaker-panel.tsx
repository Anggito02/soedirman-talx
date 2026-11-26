"use client";

import { Headphones, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDuration } from "@/lib/recordings/format";
import { speakerColor, speakerName } from "@/lib/recordings/speakers";
import { TimeButton, usePlayer, type TimeRange } from "./player";
import { useT } from "@/lib/i18n/client";


export interface SpeakerItem {
  teks: string;
  ms: number | null;
}

export interface SpeakerCard {
  /** Pembicara pertama; kartu bisa memuat beberapa label yang diberi nama sama. */
  speaker: number;
  speakers: number[];
  name: string | null;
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

/** Ringkasan per pembicara, ganti nama, dan dengar satu pembicara saja (docs/PLAN.md bagian 19). */
export function SpeakerPanel({
  recordingId,
  cards,
  summarizing,
  awaitingSummary = false,
  splitAcrossFiles,
  editable = true,
}: {
  recordingId: string;
  cards: SpeakerCard[];
  summarizing: boolean;
  /** Rekaman berstatus "Transkrip siap": ringkasan pembicara menunggu tombol "Buat summary" (bagian 29). */
  awaitingSummary?: boolean;
  /** Hanya pemilik rekaman yang memberi nama pembicara. */
  editable?: boolean;
  /** Pembicara dikenali per file, jadi orang yang sama bisa muncul lebih dari sekali. */
  splitAcrossFiles: boolean;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {t("Pembicara dikenali otomatis dari suaranya.")}{editable && t(" Beri nama supaya transkrip dan ringkasan memakai nama itu.")}
        {editable &&
          splitAcrossFiles &&
          t(" Rekaman ini terdiri dari beberapa potongan yang dikenali terpisah, jadi orang yang sama bisa muncul lebih dari sekali; beri nama yang sama untuk menyatukannya.")}
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {cards.map((card) => (
          <Card key={card.speaker} recordingId={recordingId} card={card} summarizing={summarizing} awaitingSummary={awaitingSummary} editable={editable} />
        ))}
      </div>
    </div>
  );
}
