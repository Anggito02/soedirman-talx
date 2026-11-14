import { describe, expect, it } from "vitest";
import { formatBytes, sniffAudioKind } from "./limits";

const bytes = (...values: Array<number | string>) =>
  new Uint8Array(values.flatMap((v) => (typeof v === "string" ? [...v].map((c) => c.charCodeAt(0)) : [v])));

describe("sniffAudioKind", () => {
  it("mengenali format audio dan video yang didukung dari byte awalnya", () => {
    expect(sniffAudioKind(bytes(0x1a, 0x45, 0xdf, 0xa3, 0x01))).toBe("webm");
    expect(sniffAudioKind(bytes("OggS", 0))).toBe("ogg");
    expect(sniffAudioKind(bytes("RIFF", 1, 2, 3, 4, "WAVE"))).toBe("wav");
    expect(sniffAudioKind(bytes("fLaC"))).toBe("flac");
    expect(sniffAudioKind(bytes(0, 0, 0, 0x20, "ftypM4A "))).toBe("mp4");
    expect(sniffAudioKind(bytes(0, 0, 0, 0x14, "ftypqt  "))).toBe("mp4");
    expect(sniffAudioKind(bytes("#!AMR\n"))).toBe("amr");
    expect(sniffAudioKind(bytes("ID3", 4, 0))).toBe("mp3");
    expect(sniffAudioKind(bytes(0xff, 0xfb, 0x90))).toBe("mp3");
    expect(sniffAudioKind(bytes(0xff, 0xf1, 0x50))).toBe("aac");
  });

  it("menolak file lain walau namanya .mp3", () => {
    expect(sniffAudioKind(bytes("%PDF-1.7"))).toBeNull();
    expect(sniffAudioKind(bytes("<html>"))).toBeNull();
    expect(sniffAudioKind(bytes("RIFF", 1, 2, 3, 4, "AVI "))).toBeNull();
    expect(sniffAudioKind(new Uint8Array())).toBeNull();
  });
});

describe("formatBytes", () => {
  it("menulis ukuran dalam KB atau MB dengan koma desimal", () => {
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(5.5 * 1024 * 1024)).toBe("5,5 MB");
    expect(formatBytes(200 * 1024 * 1024)).toBe("200 MB");
  });
});
