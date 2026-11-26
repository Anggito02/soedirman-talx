/**
 * Rasio kontras WCAG untuk token warna di `globals.css` (docs/PLAN.md bagian 34). Dipakai tes, supaya perubahan
 * palet kelak tidak menurunkan keterbacaan di mode terang maupun gelap.
 */

export type Tokens = ReadonlyMap<string, string>;

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Luminans relatif warna heksadesimal `#rrggbb`. */
export function luminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Bukan warna #rrggbb: ${hex}`);
  const n = Number.parseInt(match[1], 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function declarations(block: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) tokens.set(m[1], m[2].toLowerCase());
  return tokens;
}

/** Isi blok `{ … }` yang dimulai di `open` (indeks kurung buka), tanpa kurungnya. */
function blockAt(css: string, open: number): string {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error("Kurung kurawal tidak seimbang");
}

/**
 * Token mode terang (blok `:root` pertama) dan mode gelap (blok `@variant dark` di dalam `:root`). Token gelap yang tidak
 * ditulis ulang mewarisi nilai terang, sama seperti di browser.
 */
export function parseThemeTokens(css: string): { light: Tokens; dark: Tokens } {
  const rootStart = css.indexOf(":root {");
  if (rootStart < 0) throw new Error("Blok :root tidak ditemukan");
  const lightBlock = blockAt(css, css.indexOf("{", rootStart));
  const variant = css.indexOf("@variant dark {");
  if (variant < 0) throw new Error("Blok @variant dark tidak ditemukan");
  const light = declarations(lightBlock);
  const dark = new Map([...light, ...declarations(blockAt(css, css.indexOf("{", variant)))]);
  return { light, dark };
}
