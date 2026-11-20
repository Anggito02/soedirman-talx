"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { BrainItem } from "@/lib/brains/queries";

/**
 * Brain mana saja yang memuat rekaman ini. Mencentang langsung berlaku di layar dan dikembalikan
 * bila server menolaknya. Main Brain selalu tercentang dan tidak bisa dilepas.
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
  const router = useRouter();
  const [selected, setSelected] = useState(() => new Set(memberOf));
  const [error, setError] = useState<string | null>(null);
  // Brain yang permintaannya masih berjalan: kotaknya dikunci supaya PUT dan DELETE tidak saling mendahului.
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const setBusyFor = (id: string, on: boolean) =>
    setBusy((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function toggle(brain: BrainItem, checked: boolean) {
    setError(null);
    setBusyFor(brain.id, true);
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(brain.id);
      else next.delete(brain.id);
      return next;
    });
    const response = await fetch(`/api/brains/${brain.id}/recordings/${recordingId}`, {
      method: checked ? "PUT" : "DELETE",
    }).catch(() => null);
    setBusyFor(brain.id, false);
    if (!response?.ok) {
      setSelected((current) => {
        const next = new Set(current);
        if (checked) next.delete(brain.id);
        else next.add(brain.id);
        return next;
      });
      setError(`Brain "${brain.name}" gagal diubah. Coba lagi.`);
      return;
    }
    // Collective Brain langsung menyusun versi bersamanya; pilihan versi di halaman perlu diperbarui.
    if (brain.type === "collective") router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        {brains.map((brain) => (
          <li key={brain.id}>
            <label className="inline-flex items-center gap-2 text-[15px]">
              <input
                type="checkbox"
                checked={selected.has(brain.id)}
                disabled={brain.type === "main" || busy.has(brain.id)}
                onChange={(e) => void toggle(brain, e.target.checked)}
                className="size-4 accent-[var(--nila)]"
              />
              <span className={brain.type === "main" ? "text-muted-foreground" : "font-semibold text-nila-pekat"}>{brain.name}</span>
              {brain.type === "collective" && <span className="text-xs text-muted-foreground">bersama tim</span>}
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
