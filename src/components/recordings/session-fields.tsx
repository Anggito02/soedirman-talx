"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LANGUAGES, SESSION_TYPES, type SessionTypeValue } from "@/lib/recordings/limits";import { useT } from "@/lib/i18n/client";


export interface SessionFieldValues {
  title: string;
  sessionType: SessionTypeValue;
  language: string;
}

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-[15px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60";

/** Judul, jenis sesi, dan bahasa: isian yang sama untuk rekam langsung dan unggah. */
export function SessionFields({
  values,
  onChange,
  disabled,
  showTitle = true,
}: {
  values: SessionFieldValues;
  onChange: (values: SessionFieldValues) => void;
  disabled?: boolean;
  showTitle?: boolean;
}) {
  const t = useT();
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
      {values.sessionType === "interview" && (
        <p className="rounded-lg border border-kunyit/40 bg-accent px-3.5 py-2.5 text-sm text-accent-foreground sm:col-span-2">
          {t("Pastikan narasumber sudah setuju direkam sebelum mulai.")}</p>
      )}
    </div>
  );
}
