/** Satu rentang byte "bytes=a-b", "bytes=a-", atau "bytes=-n". Rentang ganda tidak didukung. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null | "invalid" {
  if (!header) return null;
  const match = header.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (match[1] === "" && match[2] === "")) return "invalid";
  let start: number;
  let end: number;
  if (match[1] === "") {
    const suffix = Number(match[2]);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start > end || start >= size) return "invalid";
  return { start, end };
}

/**
 * Untuk berkas yang tersimpan sebagai beberapa objek berurutan: bagian tiap objek yang termasuk dalam
 * rentang byte [start, end] (inklusif) pada berkas gabungannya.
 */
export function sliceAcross(
  sizes: number[],
  start: number,
  end: number,
): Array<{ index: number; offset: number; length: number }> {
  const slices: Array<{ index: number; offset: number; length: number }> = [];
  let base = 0;
  for (const [index, size] of sizes.entries()) {
    const from = Math.max(start, base);
    const to = Math.min(end, base + size - 1);
    if (from <= to) slices.push({ index, offset: from - base, length: to - from + 1 });
    base += size;
    if (base > end) break;
  }
  return slices;
}
