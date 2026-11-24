"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { BrainItem } from "@/lib/brains/queries";
import { useT } from "@/lib/i18n/client";


/**
 * Brain mana saja yang memuat rekaman ini. Mencentang langsung berlaku di layar dan dikembalikan bila server
 * menolaknya. Main Brain selalu tercentang dan tidak bisa dilepas.
 *
 * Yang tampil adalah data server (`memberOf`), ditimpa pilihan pengguna yang belum tercermin di sana. Dengan begitu
 * halaman bisa diperbarui (mis. setelah saran koneksi diterima) tanpa memasang ulang komponen dan tanpa menghapus
 * status permintaan yang masih berjalan.
 */
export function RecordingBrains({
  recordingId,
  brains,
  memberOf,
}: {
  recordingId: string;
  brains: BrainItem[];
  memberOf: string[];
}) {
  const t = useT();
  const router = useRouter();
  // Pilihan pengguna per brain yang mungkin belum sampai ke data server.
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [error, setError] = useState<string | null>(null);
  // Brain yang permintaannya masih berjalan: kotaknya dikunci supaya PUT dan DELETE tidak saling mendahului.
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const server = new Set(memberOf);
  const isChecked = (id: string) => chosen.get(id) ?? server.has(id);

  // Saat data server berubah (setelah dimuat ulang), pilihan yang sudah tercermin di sana dan permintaannya tidak sedang
  // berjalan dibuang, supaya tidak menimpa perubahan berikutnya dari tempat lain. Disesuaikan saat render (pola React
  // "menyesuaikan state saat props berubah"), bukan dengan memasang ulang komponen: galat dan kunci tetap utuh.
  const serverKey = [...memberOf].sort().join(",");
  const [seenServer, setSeenServer] = useState(serverKey);
  if (seenServer !== serverKey) {
    setSeenServer(serverKey);
    const settled = [...chosen].filter(([id, value]) => !busy.has(id) && value === server.has(id));
    if (settled.length > 0) {
      setChosen((current) => {
        const next = new Map(current);
        for (const [id] of settled) next.delete(id);
        return next;
      });
    }
  }

  const setBusyFor = (id: string, on: boolean) =>
    setBusy((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const choose = (id: string, value: boolean | null) =>
    setChosen((current) => {
      const next = new Map(current);
      if (value === null) next.delete(id);
      else next.set(id, value);
      return next;
    });

  async function toggle(brain: BrainItem, checked: boolean) {
    setError(null);
    setBusyFor(brain.id, true);
    choose(brain.id, checked);
    const response = await fetch(`/api/brains/${brain.id}/recordings/${recordingId}`, {
      method: checked ? "PUT" : "DELETE",
    }).catch(() => null);
    setBusyFor(brain.id, false);
    if (!response?.ok) {
      // Kembali ke data server.
      choose(brain.id, null);
      setError(t("Brain \"{v0}\" gagal diubah. Coba lagi.", { v0: brain.name }));
      return;
    }
    // Data server dimuat ulang; pilihan sementara dibuang begitu tercermin di sana (lihat di atas). Collective Brain
    // juga langsung menyusun versi bersamanya.
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        {brains.map((brain) => (
          <li key={brain.id}>
            <label className="inline-flex min-h-11 items-center gap-2 text-[15px] sm:min-h-0">
              <input
                type="checkbox"
                checked={isChecked(brain.id)}
                disabled={brain.type === "main" || busy.has(brain.id)}
                onChange={(e) => void toggle(brain, e.target.checked)}
                className="size-4 accent-[var(--nila)]"
              />
              <span className={brain.type === "main" ? "text-muted-foreground" : "font-semibold text-nila-pekat"}>{brain.name}</span>
              {brain.type === "collective" && <span className="text-xs text-muted-foreground">{t("bersama tim")}</span>}
            </label>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
