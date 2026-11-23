import { describe, expect, it } from "vitest";
import { EN } from "./en";
import { collectKeys } from "./keys";

const vars = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("kamus bahasa Inggris", () => {
  const keys = collectKeys(process.cwd());

  it("menerjemahkan setiap teks antarmuka", () => {
    const missing = [...keys].filter(([text]) => !(text in EN)).map(([text, where]) => `${where}: ${text}`);
    expect(missing).toEqual([]);
  });

  it("tidak menyimpan terjemahan yang sudah tidak dipakai", () => {
    expect(Object.keys(EN).filter((text) => !keys.has(text))).toEqual([]);
  });

  it("memakai nilai `{nama}` yang sama dengan teks aslinya", () => {
    const mismatched = Object.entries(EN).filter(([id, en]) => vars(id).join() !== vars(en).join());
    expect(mismatched).toEqual([]);
  });
});
