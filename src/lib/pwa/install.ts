"use client";

import { useSyncExternalStore } from "react";

/**
 * Status pemasangan aplikasi ke layar utama (docs/PLAN.md bagian 25). Chrome dan Edge mengirim `beforeinstallprompt`
 * sekali, segera setelah halaman dimuat; event itu disimpan di sini (lewat `InstallPromptListener` di layout akar)
 * supaya tombol "Pasang aplikasi" di Pengaturan tetap bisa memakainya walau dibuka belakangan.
 */

/** Bagian event `beforeinstallprompt` yang dipakai (belum ada di tipe DOM bawaan). */
export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState = "installed" | "prompt" | "ios" | "android" | "manual" | "unknown";

let deferred: InstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function rememberInstallPrompt(event: InstallPromptEvent): void {
  deferred = event;
  notify();
}

export function markInstalled(): void {
  installedNow = true;
  deferred = null;
  notify();
}

function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}

/** iPhone dan iPad (termasuk iPadOS yang mengaku Mac), tempat pemasangan hanya lewat menu Bagikan Safari. */
function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

function currentState(): InstallState {
  if (installedNow || isStandalone()) return "installed";
  if (deferred) return "prompt";
  if (isIos()) return "ios";
  // Chrome Android baru menawarkan tombol pasang setelah situs dipakai sebentar; menunya selalu bisa dipakai.
  if (/Android/.test(navigator.userAgent)) return "android";
  return "manual";
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    media.removeEventListener("change", onChange);
  };
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, currentState, () => "unknown");
}

/** Menampilkan dialog pasang bawaan browser. `true` bila pengguna menyetujui. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  deferred = null;
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "accepted") markInstalled();
    return outcome === "accepted";
  } catch {
    // Event sudah dipakai atau tidak sah lagi; browser akan mengirim yang baru bila pemasangan masih mungkin.
    return false;
  } finally {
    notify();
  }
}
