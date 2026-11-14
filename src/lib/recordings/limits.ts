/**
 * Batas dan format rekaman (docs/PLAN.md bagian 7 dan 7a). Dipakai di browser dan di server,
 * jadi file ini tidak boleh mengimpor apa pun yang khusus salah satunya.
 */

/** Panjang potongan rekam langsung dan potongan unggahan besar. */
export const CHUNK_MS = 5 * 60_000;
/** Ukuran maksimal satu potongan yang dikirim ke server (batas permintaan Workers 100 MB). */
export const MAX_CHUNK_BYTES = 25 * 1024 * 1024;
/** File unggahan sampai ukuran ini dikirim utuh sebagai satu potongan, tanpa diolah di browser. */
export const DIRECT_UPLOAD_MAX_BYTES = MAX_CHUNK_BYTES;
export const MAX_FILE_BYTES = 500 * 1024 * 1024;
export const MAX_FILES = 10;
/** Durasi maksimal satu rekaman. */
export const MAX_DURATION_MS = 4 * 60 * 60_000;
/**
 * Unggahan di atas DIRECT_UPLOAD_MAX_BYTES dipotong di browser. Batas durasinya lebih kecil dari
 * MAX_DURATION_MS karena audionya harus dibuka seluruhnya di memori (uji teknis 3).
 */
export const BROWSER_SPLIT_MAX_DURATION_MS = 2 * 60 * 60_000;

export const SESSION_TYPES = [
  { value: "meeting", label: "Rapat" },
  { value: "learning", label: "Pembelajaran" },
  { value: "interview", label: "Interview" },
  { value: "other", label: "Lainnya" },
] as const;
export type SessionTypeValue = (typeof SESSION_TYPES)[number]["value"];

export const LANGUAGES = [
  { value: "", label: "Deteksi otomatis" },
  { value: "id", label: "Indonesia" },
  { value: "jv", label: "Jawa" },
  { value: "su", label: "Sunda" },
] as const;

/** Ekstensi yang diterima pemilih file; jenis sebenarnya diperiksa dari isi file. */
export const ACCEPT_ATTR =
  "audio/*,video/mp4,video/quicktime,video/webm,.mp3,.m4a,.aac,.wav,.ogg,.opus,.oga,.webm,.flac,.amr,.mp4,.mov";

export type AudioKind = "webm" | "ogg" | "mp3" | "wav" | "flac" | "mp4" | "amr" | "aac";

/** MIME yang dipakai saat menyimpan dan mengirim ke model transkripsi. */
export const KIND_MIME: Record<AudioKind, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  flac: "audio/flac",
  mp4: "audio/mp4",
  amr: "audio/amr",
  aac: "audio/aac",
};

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((b, i) => bytes[offset + i] === b);

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/**
 * Menentukan jenis audio dari byte awal file, bukan dari nama atau MIME kiriman pengguna
 * (docs/PLAN.md bagian 12). Mengembalikan `null` untuk jenis yang tidak didukung.
 */
export function sniffAudioKind(head: Uint8Array): AudioKind | null {
  if (startsWith(head, [0x1a, 0x45, 0xdf, 0xa3])) return "webm"; // EBML: WebM/Matroska
  if (startsWith(head, ascii("OggS"))) return "ogg";
  if (startsWith(head, ascii("RIFF")) && startsWith(head, ascii("WAVE"), 8)) return "wav";
  if (startsWith(head, ascii("fLaC"))) return "flac";
  if (startsWith(head, ascii("ftyp"), 4)) return "mp4"; // MP4, M4A, MOV, 3GP
  if (startsWith(head, ascii("#!AMR"))) return "amr";
  if (startsWith(head, ascii("ID3"))) return "mp3";
  if (head.length >= 2 && head[0] === 0xff) {
    if ((head[1] & 0xf6) === 0xf0) return "aac"; // ADTS
    if ((head[1] & 0xe0) === 0xe0) return "mp3"; // frame MPEG audio
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0).replace(".", ",")} MB`;
}
