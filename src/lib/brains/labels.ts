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
  viewer: "Pembaca",
};

export const ROLE_NOTE: Record<BrainRole, string> = {
  owner: "Mengelola anggota, mengubah, dan menghapus brain.",
  editor: "Menaruh rekamannya sendiri, menyusun summary, dan mengelola kamus istilah.",
  viewer: "Membaca rekaman, transkrip, summary, dan peta.",
};

/** "Main Brain, 5 rekaman, dilihat oleh: hanya kamu" atau "Collective Brain, 3 rekaman, 4 orang, peranmu: Editor". */
export function brainMeta(brain: Pick<BrainItem, "type" | "recordingCount" | "memberCount" | "role">): string {
  const base = `${TYPE_LABEL[brain.type]}, ${brain.recordingCount} rekaman`;
  if (brain.type !== "collective") return `${base}, dilihat oleh: hanya kamu`;
  return `${base}, ${brain.memberCount} orang, peranmu: ${ROLE_LABEL[brain.role]}`;
}

export const canEdit = (role: BrainRole) => role === "owner" || role === "editor";
