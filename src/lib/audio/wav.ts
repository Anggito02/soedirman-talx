/** Fungsi WAV murni (mono PCM 16-bit), dipakai di browser dan di tes. */

export const WAV_HEADER_BYTES = 44;

/** Header WAV untuk `totalSamples` sampel mono 16-bit. */
export function wavHeader(totalSamples: number, sampleRate: number): Uint8Array<ArrayBuffer> {
  const dataBytes = totalSamples * 2;
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // ukuran blok fmt
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte per detik
  view.setUint16(32, 2, true); // byte per sampel
  view.setUint16(34, 16, true); // bit per sampel
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);
  return new Uint8Array(buffer);
}

/** Sampel float [-1, 1] sebagai PCM 16-bit little-endian. */
export function encodePcm16(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}

/** Menulis audio mono PCM 16-bit sebagai berkas WAV utuh. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(WAV_HEADER_BYTES + samples.length * 2);
  out.set(wavHeader(samples.length, sampleRate), 0);
  out.set(encodePcm16(samples), WAV_HEADER_BYTES);
  return out;
}

/** Batas potongan [mulai, akhir) dalam sampel, dengan tumpang-tindih antarpotongan. */
export function chunkRanges(
  totalSamples: number,
  chunkSamples: number,
  overlapSamples: number,
): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  const step = chunkSamples - overlapSamples;
  for (let start = 0; start < totalSamples; start += step) {
    const end = Math.min(totalSamples, start + chunkSamples);
    ranges.push({ start, end });
    if (end === totalSamples) break;
  }
  return ranges;
}
