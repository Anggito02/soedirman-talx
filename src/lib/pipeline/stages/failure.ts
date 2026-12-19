import { DEEPSEEK_ACCOUNT_MESSAGE } from "@/lib/ai/deepseek";
import { AI_QUOTA_MESSAGE } from "@/lib/ai/workers-ai";
import { UserFacingError } from "./context";

/** Penyebab galat berantai untuk log Workers, dan pesan umum yang boleh dilihat pengguna. */
export function describeFailure(cause: unknown): { log: string; message: string } {
  const chain: string[] = [];
  for (let c: unknown = cause; c instanceof Error && chain.length < 4; c = c.cause) chain.push(`${c.name}: ${c.message}`);
  // Pesan disimpan dalam bahasa Indonesia lalu diterjemahkan di klien lewat `t(...)`.
  const shown =
    cause instanceof UserFacingError
      ? cause
      : chain.some((line) => line.includes(DEEPSEEK_ACCOUNT_MESSAGE))
        ? new UserFacingError("Layanan AI sedang tidak tersedia. Hasil yang sudah ada tersimpan; proses ulang lagi beberapa saat lagi.")
        : chain.some((line) => line.includes(AI_QUOTA_MESSAGE))
          ? new UserFacingError("Jatah AI harian sudah habis. Hasil yang sudah ada tersimpan; proses ulang lagi setelah jatahnya pulih (biasanya esok hari).")
          : new UserFacingError("Pemrosesan gagal. Coba lagi beberapa saat lagi.");
  return { log: chain.join(" <- ").slice(0, 1000), message: shown.message };
}
