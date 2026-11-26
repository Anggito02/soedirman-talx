"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LANGUAGES, SESSION_TYPES, type SessionTypeValue } from "@/lib/recordings/limits";
import { useT } from "@/lib/i18n/client";

export interface SessionFieldValues {
  title: string;
  sessionType: SessionTypeValue;
  language: string;
  /** Brain tambahan selain Main Brain (docs/PLAN.md bagian 26); boleh kosong. */
  brainIds: string[];
  /** Masuk Main Brain (docs/PLAN.md bagian 30); bawaannya tercentang. */
  mainBrain: boolean;
}

/** Brain yang bisa dipilih saat membuat rekaman: Main Brain (bawaannya tercentang) dan brain yang boleh disunting. */
export interface BrainChoice {
  id: string;
  name: string;
  type: "main" | "private" | "collective";
}

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-[15px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60";

/** Judul, jenis sesi, bahasa, dan brain tujuan: isian yang sama untuk rekam langsung dan unggah. */
export function SessionFields({
  values,
  onChange,
  disabled,
  showTitle = true,
  brains = [],
}: {
  values: SessionFieldValues;
  onChange: (values: SessionFieldValues) => void;
  disabled?: boolean;
  showTitle?: boolean;
  brains?: BrainChoice[];
}) {
  const t = useT();
  const toggleBrain = (id: string, checked: boolean) =>
    onChange({ ...values, brainIds: checked ? [...values.brainIds, id] : values.brainIds.filter((b) => b !== id) });
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {showTitle && (
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="judul">{t("Judul")}</Label>
          <Input
            id="judul"
            value={values.title}
            onChange={(e) => onChange({ ...values, title: e.target.value })}
            placeholder={t("Mis. Musyawarah Dusun Krajan")}
            maxLength={200}
            required
            disabled={disabled}
            className="h-11 bg-card px-3.5 text-[15px]"
          />
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="jenis">{t("Jenis sesi")}</Label>
        <select
          id="jenis"
          className={selectClass}
          value={values.sessionType}
          disabled={disabled}
          onChange={(e) => onChange({ ...values, sessionType: e.target.value as SessionTypeValue })}
        >
          {SESSION_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="bahasa">{t("Bahasa yang dipakai")}</Label>
        <select
          id="bahasa"
          className={selectClass}
          value={values.language}
          disabled={disabled}
          onChange={(e) => onChange({ ...values, language: e.target.value })}
        >
          {LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      {brains.length > 0 && (
        <fieldset className="flex flex-col gap-2 sm:col-span-2" disabled={disabled}>
          <legend className="mb-2 text-sm font-medium">{t("Masukkan ke brain")}</legend>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {brains.map((brain) => (
              <li key={brain.id}>
                <label className="inline-flex min-h-11 items-center gap-2 text-[15px] sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={brain.type === "main" ? values.mainBrain : values.brainIds.includes(brain.id)}
                    onChange={(e) =>
                      brain.type === "main" ? onChange({ ...values, mainBrain: e.target.checked }) : toggleBrain(brain.id, e.target.checked)
                    }
                    className="size-4 accent-[var(--nila)]"
                  />
                  <span className="font-semibold text-nila-pekat">{brain.name}</span>
                  {brain.type === "collective" && <span className="text-xs text-muted-foreground">{t("bersama tim")}</span>}
                </label>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            {values.mainBrain
              ? t("Brain bisa diubah nanti dari halaman rekaman.")
              : t("Tanpa Main Brain, summary disusun netral: tanpa konteks dan preferensi summary pribadimu. Rekaman tetap ada di Semua rekaman.")}</p>
        </fieldset>
      )}
      {values.sessionType === "interview" && (
        <p className="rounded-lg border border-kunyit/40 bg-accent px-3.5 py-2.5 text-sm text-accent-foreground sm:col-span-2">
          {t("Pastikan narasumber sudah setuju direkam sebelum mulai.")}</p>
      )}
    </div>
  );
}
