import { describe, expect, it } from "vitest";
import { sniffAudioKind } from "@/lib/recordings/limits";
import { chunkRanges, encodeWav } from "./wav";

describe("encodeWav", () => {
  it("menulis kepala WAV yang benar dan dikenali sebagai WAV", () => {
    const wav = encodeWav(new Float32Array([0, 0.5, -1, 1]), 16_000);
    const view = new DataView(wav.buffer);
    expect(wav.byteLength).toBe(44 + 4 * 2);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(40, true)).toBe(8);
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true), view.getInt16(50, true)]).toEqual([
      0, 16383, -32768, 32767,
    ]);
    expect(sniffAudioKind(wav.subarray(0, 16))).toBe("wav");
  });
});

describe("chunkRanges", () => {
  it("memotong dengan tumpang-tindih dan tidak menyisakan potongan kosong", () => {
    expect(chunkRanges(25, 10, 2)).toEqual([
      { start: 0, end: 10 },
      { start: 8, end: 18 },
      { start: 16, end: 25 },
    ]);
  });

  it("audio pendek menjadi satu potongan", () => {
    expect(chunkRanges(5, 10, 2)).toEqual([{ start: 0, end: 5 }]);
  });
});
