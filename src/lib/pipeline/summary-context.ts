import type { SummaryPrefs } from "@/lib/prefs/schemas";
import type { BrainContext } from "./prompts";

/**
 * Konteks summary dasar (docs/PLAN.md bagian 30). Rekaman di Main Brain memakai konteks pribadi pemiliknya: profil
 * pengetahuan Main Brain dan preferensi summary. Rekaman yang tidak masuk Main Brain disusun netral, tanpa keduanya,
 * seperti versi Collective Brain. Kamus istilah tidak termasuk di sini; kamus Main Brain tetap dipakai transkripsi.
 */
export type SummaryContextMode = "pribadi" | "netral";

export interface BaseSummaryContext {
  mode: SummaryContextMode;
  context: BrainContext;
  prefs?: SummaryPrefs;
}

export function baseSummaryContext(job: { inMainBrain: boolean; brainSummary: string | null; prefs: SummaryPrefs }): BaseSummaryContext {
  return job.inMainBrain
    ? { mode: "pribadi", context: { summary: job.brainSummary }, prefs: job.prefs }
    : { mode: "netral", context: { summary: null } };
}

/**
 * Konteks yang dipakai summary tersimpan. Summary dari sebelum bagian 30 tidak mencatatnya; semuanya disusun dengan
 * konteks pribadi, karena saat itu setiap rekaman selalu masuk Main Brain.
 */
export function storedContextMode(quality: unknown): SummaryContextMode {
  const konteks = typeof quality === "object" && quality !== null ? (quality as { konteks?: unknown }).konteks : undefined;
  return konteks === "netral" ? "netral" : "pribadi";
}

/** Summary perlu ditawarkan untuk disusun ulang karena keanggotaan Main Brain rekaman berubah. */
export function contextChanged(quality: unknown, inMainBrain: boolean): boolean {
  return storedContextMode(quality) !== (inMainBrain ? "pribadi" : "netral");
}
