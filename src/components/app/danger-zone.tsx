"use client";

import { TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { sameName } from "@/lib/confirm-name";
import { useT } from "@/lib/i18n/client";
import { startNavigationProgress } from "@/components/nav/navigation-progress";

/**
 * Zona berbahaya di bagian bawah halaman (docs/PLAN.md bagian 32): menghapus rekaman atau brain setelah pengguna
 * mengetik ulang namanya, seperti menghapus repositori di GitHub.
 */
export function DangerZone({ kind, id, name }: { kind: "rekaman" | "brain"; id: string; name: string }) {
  const t = useT();
  const router = useRouter();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recording = kind === "rekaman";
  const matches = sameName(typed, name);

  async function remove(event: FormEvent) {
    event.preventDefault();
    if (!matches) return;
    setBusy(true);
    setError(null);
    const response = await fetch(recording ? `/api/recordings/${id}` : `/api/brains/${id}`, { method: "DELETE" }).catch(
      () => null,
    );
    if (!response?.ok) {
      setError(recording ? t("Rekaman gagal dihapus. Coba lagi.") : t("Brain gagal dihapus. Coba lagi."));
      setBusy(false);
      return;
    }
    startNavigationProgress();
    router.push("/beranda");
    router.refresh();
  }

  return (
    <section aria-labelledby={`${inputId}-judul`} className="flex flex-col gap-4 rounded-2xl border border-destructive/40 px-5 py-5 sm:px-6">
      <div className="flex items-start gap-3">
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div>
          <h2 id={`${inputId}-judul`} className="text-lg font-bold text-destructive">
            {t("Zona berbahaya")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {recording
              ? t("Menghapus rekaman ini beserta audio, transkrip, summary, dan link berbaginya. Tidak bisa dikembalikan.")
              : t("Menghapus brain ini beserta summary-nya. Rekamannya tetap ada di Main Brain. Tidak bisa dikembalikan.")}
          </p>
        </div>
      </div>

      {!open ? (
        <Button
          variant="outline"
          className="h-11 w-fit border-destructive/50 bg-card px-4 text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => setOpen(true)}
        >
          {recording ? t("Hapus rekaman…") : t("Hapus brain…")}
        </Button>
      ) : (
        <form onSubmit={remove} className="flex flex-col gap-3">
          <label htmlFor={inputId} className="text-sm">
            {t("Untuk memastikan, ketik ulang namanya: {nama}", { nama: name })}
          </label>
          <input
            id={inputId}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy}
            className="h-11 w-full max-w-lg rounded-lg border border-input bg-card px-3 text-[15px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="destructive" className="h-11 gap-2 px-4" disabled={!matches || busy}>
              {busy && <Spinner />}
              {recording ? t("Hapus rekaman ini") : t("Hapus brain ini")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 bg-card px-4"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setTyped("");
                setError(null);
              }}
            >
              {t("Batal")}
            </Button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
