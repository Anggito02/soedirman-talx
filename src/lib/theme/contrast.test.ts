import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseThemeTokens, type Tokens } from "./contrast";

/**
 * Keterbacaan token warna (docs/PLAN.md bagian 34): teks minimal 4,5:1 (WCAG AA), tepi kolom isian dan objek grafis
 * minimal 3:1, dan tiga tingkat permukaan (latar → kartu → terangkat) di mode gelap jelas berbeda.
 */

const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
const { light, dark } = parseThemeTokens(css);
const WHITE = "#ffffff";

const color = (tokens: Tokens, name: string) => {
  if (name.startsWith("#")) return name;
  const value = tokens.get(name);
  if (!value) throw new Error(`Token --${name} tidak ada`);
  return value;
};

const SURFACES = ["background", "card", "popover"];
const TEXT = ["foreground", "muted-foreground", "nila", "nila-pekat", "destructive"];
const SPEAKERS = Array.from({ length: 8 }, (_, i) => `pembicara-${i + 1}`);
const CLOUDS = Array.from({ length: 8 }, (_, i) => `peta-${i + 1}`);

type Pair = [foreground: string, background: string, minimum: number];

const PAIRS: Pair[] = [
  ...SURFACES.flatMap((s) => TEXT.map((t): Pair => [t, s, 4.5])),
  [WHITE, "nila-latar", 4.5],
  [WHITE, "nila-latar-hover", 4.5],
  [WHITE, "destructive-latar", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["secondary-foreground", "secondary", 4.5],
  ["kunyit-foreground", "kunyit", 4.5],
  ["accent-foreground", "accent", 4.5],
  ["input", "background", 3],
  ["input", "card", 3],
  // Nama pembicara ditulis dengan warnanya sendiri di kartu pembicara.
  ...SPEAKERS.map((s): Pair => [s, "card", 4.5]),
  // Garis tepi awan dan simpul peta konsep: objek grafis.
  ...CLOUDS.map((c): Pair => [c, "card", 3]),
];

describe.each([
  ["terang", light],
  ["gelap", dark],
] as const)("kontras token mode %s", (_mode, tokens) => {
  it.each(PAIRS)("%s di atas %s minimal %s:1", (fg, bg, minimum) => {
    expect(contrastRatio(color(tokens, fg), color(tokens, bg))).toBeGreaterThanOrEqual(minimum);
  });
});

describe("permukaan mode gelap", () => {
  // Diaktifkan saat palet pilihan pemilik dipasang (docs/PLAN.md bagian 34); palet lama memakai warna yang sama untuk
  // kartu dan permukaan terangkat.
  it.skip("kartu lebih terang daripada latar halaman, dan permukaan terangkat lebih terang daripada kartu", () => {
    expect(contrastRatio(dark.get("card")!, dark.get("background")!)).toBeGreaterThanOrEqual(1.12);
    expect(contrastRatio(dark.get("popover")!, dark.get("card")!)).toBeGreaterThanOrEqual(1.12);
  });
});

describe("parseThemeTokens", () => {
  it("token gelap yang tidak ditulis ulang mewarisi nilai terang", () => {
    const parsed = parseThemeTokens(":root {\n  --a: #111111;\n  --b: #222222;\n}\n:root {\n  @variant dark {\n    --a: #eeeeee;\n  }\n}");
    expect(parsed.light.get("a")).toBe("#111111");
    expect(parsed.dark.get("a")).toBe("#eeeeee");
    expect(parsed.dark.get("b")).toBe("#222222");
  });

  it("menghitung rasio kontras hitam-putih 21:1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });
});
