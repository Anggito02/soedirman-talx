// Membuat ikon PNG aplikasi dari tanda logo (docs/PLAN.md bagian 25). Jalankan ulang bila logo berubah:
//   node scripts/make-icons.mjs
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const NILA = "#1e2a5e";
const KUNYIT = "#e8a917";

/** Isi tanda logo pada kotak 28×28 (sama dengan src/app/icon.svg dan LogoMark). */
const MARK = `
  <g stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none">
    <path d="M6 12v4M10 9v10M14 11.5v5"/>
  </g>
  <path d="M14 14h4" stroke="${KUNYIT}" stroke-width="2" stroke-linecap="round" fill="none"/>
  <circle cx="21" cy="14" r="2.6" fill="${KUNYIT}"/>`;

/** Ikon biasa: kotak bersudut bulat seperti favicon. */
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28">
  <rect width="28" height="28" rx="7" fill="${NILA}"/>${MARK}
</svg>`;

/**
 * Latar penuh tanpa sudut, tanda diperkecil ke tengah. `scale` 0.8 menjaga tanda di dalam zona aman ikon maskable
 * Android (lingkaran 80%: titik terjauh 8,7 dari radius aman 11,2); ikon Apple memakai 0.88 karena iOS hanya membulatkan sudut.
 */
const fullBleed = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28">
  <rect width="28" height="28" fill="${NILA}"/>
  <g transform="translate(14 14) scale(${scale}) translate(-14 -14)">${MARK}</g>
</svg>`;

const root = path.resolve(import.meta.dirname, "..");
const outputs = [
  { file: "public/icons/icon-192.png", svg: rounded, size: 192 },
  { file: "public/icons/icon-512.png", svg: rounded, size: 512 },
  { file: "public/icons/maskable-512.png", svg: fullBleed(0.8), size: 512 },
  { file: "src/app/apple-icon.png", svg: fullBleed(0.88), size: 180 },
];

for (const { file, svg, size } of outputs) {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  await sharp(Buffer.from(svg), { density: (size / 28) * 72 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(target);
  console.log(`${file} (${size}×${size})`);
}
