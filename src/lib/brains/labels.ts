import { ID_T, type Translate } from "@/lib/i18n/locales";
import type { BrainItem, BrainRole } from "./queries";

/** Teks tampilan untuk jenis brain dan peran anggota (bahasa antarmuka: Indonesia). */

export const TYPE_LABEL: Record<BrainItem["type"], string> = {
  main: "Main Brain",
  private: "Private Brain",
  collective: "Collective Brain",
};

export const ROLE_LABEL: Record<BrainRole, string> = {
  owner: "Pemilik",
  editor: "Editor",
  viewer: "Viewer",
};

export const ROLE_NOTE: Record<BrainRole, string> = {
  owner: "Mengelola anggota, mengubah, dan menghapus brain.",
  editor: "Menaruh rekamannya sendiri, menyusun summary, dan mengelola kamus istilah.",
  viewer: "Membaca rekaman, transkrip, summary, dan peta.",
};

/** "Main Brain, 5 rekaman, dilihat oleh: hanya kamu" atau "Collective Brain, 3 rekaman, 4 orang, peranmu: Editor". */
export function brainMeta(brain: Pick<BrainItem, "type" | "recordingCount" | "memberCount" | "role">, t: Translate = ID_T): string {
  if (brain.type !== "collective") {
    return t("{jenis}, {n} rekaman, dilihat oleh: hanya kamu", { jenis: TYPE_LABEL[brain.type], n: brain.recordingCount });
  }
  return t("{jenis}, {n} rekaman, {orang} orang, peranmu: {peran}", {
    jenis: TYPE_LABEL[brain.type],
    n: brain.recordingCount,
    orang: brain.memberCount,
    peran: t(ROLE_LABEL[brain.role]),
  });
}

export const canEdit = (role: BrainRole) => role === "owner" || role === "editor";

/** Brain yang bisa dipilih saat membuat rekaman: Main Brain (selalu ikut) dan brain yang boleh disunting. */
export const brainChoices = (brains: ReadonlyArray<{ id: string; name: string; type: "main" | "private" | "collective"; role: BrainRole }>) =>
  brains.filter((b) => b.type === "main" || canEdit(b.role)).map(({ id, name, type }) => ({ id, name, type }));
