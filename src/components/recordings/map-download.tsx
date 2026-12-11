"use client";

import { Download, Printer } from "lucide-react";
import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n/client";
import type { MindMap, MindMapNode } from "@/lib/recordings/mindmap";

/**
 * Unduh peta sebagai PNG atau PDF (docs/PLAN.md bagian 35, potongan 4), seluruhnya di browser tanpa pustaka dan tanpa
 * biaya server:
 * - peta konsep: SVG kanvas disalin utuh (tanpa geser dan zoom), warna token CSS diganti nilai warnanya, lalu digambar
 *   ke kanvas;
 * - mind map: kerangka bertingkat digambar langsung ke kanvas dari datanya;
 * - PDF: gambar yang sama dicetak lewat dialog cetak browser ("Simpan sebagai PDF").
 */

type Source = { kind: "svg"; containerId: string } | { kind: "mindmap"; map: MindMap };

const SCALE = 2;
const PAD = 24;

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#000";

/** SVG peta konsep tanpa transformasi geser/zoom, dengan warna yang sudah dihitung, sebagai teks XML. */
function svgSnapshot(svg: SVGSVGElement): { xml: string; w: number; h: number } {
  const content = svg.querySelector(":scope > g") as SVGGElement | null;
  const box = (content ?? svg).getBBox();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const originals = [svg, ...svg.querySelectorAll("*")];
  const copies = [clone, ...clone.querySelectorAll("*")];
  originals.forEach((el, i) => {
    const copy = copies[i] as Element;
    const style = getComputedStyle(el);
    for (const attr of ["fill", "stroke"] as const) {
      const value = copy.getAttribute(attr);
      if (value?.includes("var(")) copy.setAttribute(attr, style.getPropertyValue(attr));
    }
    if (el.tagName === "text") copy.setAttribute("font-family", `${style.fontFamily}, sans-serif`);
  });
  clone.querySelector(":scope > g")?.removeAttribute("transform");
  const x = box.x - PAD;
  const y = box.y - PAD;
  const w = box.width + PAD * 2;
  const h = box.height + PAD * 2;
  clone.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
  clone.setAttribute("width", String(w));
  clone.setAttribute("height", String(h));
  clone.removeAttribute("class");
  clone.removeAttribute("style");
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  background.setAttribute("x", String(x));
  background.setAttribute("y", String(y));
  background.setAttribute("width", String(w));
  background.setAttribute("height", String(h));
  background.setAttribute("fill", cssVar("--card"));
  clone.insertBefore(background, clone.firstChild);
  return { xml: new XMLSerializer().serializeToString(clone), w, h };
}

async function svgToCanvas(svg: SVGSVGElement): Promise<HTMLCanvasElement> {
  const { xml, w, h } = svgSnapshot(svg);
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(w * SCALE);
    canvas.height = Math.ceil(h * SCALE);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("kanvas tidak tersedia");
    ctx.scale(SCALE, SCALE);
    ctx.drawImage(image, 0, 0, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Baris-baris teks yang dibungkus supaya muat selebar `max`. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Konteks gambar 2D; galatnya ditangkap pemanggil unduhan dan ditampilkan sebagai "gagal diunduh". */
function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("kanvas tidak tersedia");
  return ctx;
}

/** Mind map sebagai kerangka bertingkat: pusat di atas, cabang dan ranting menjorok, warna dan penanda ikut. */
function mindMapToCanvas(map: MindMap, labels: { penting: string; selesai: string }): HTMLCanvasElement {
  const width = 960;
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const measure = context2d(document.createElement("canvas"));
  type Row = { depth: number; lines: string[]; node: MindMapNode | null; bold: boolean };
  const rows: Row[] = [];
  const push = (node: MindMapNode | null, text: string, depth: number) => {
    measure.font = `${depth <= 1 ? "bold " : ""}16px ${font}`;
    const marks = node?.marks?.map((m) => `[${labels[m]}]`).join(" ") ?? "";
    const full = [text, marks].filter(Boolean).join(" ");
    rows.push({ depth, lines: wrap(measure, full, width - PAD * 2 - depth * 28 - 20), node, bold: depth <= 1 });
    if (node?.note) {
      measure.font = `14px ${font}`;
      rows.push({ depth: depth + 0.5, lines: wrap(measure, node.note, width - PAD * 2 - depth * 28 - 34), node: null, bold: false });
    }
  };
  push(null, map.center, 0);
  const visit = (nodes: MindMapNode[], depth: number) => {
    for (const node of nodes) {
      push(node, node.by ? `${node.text} — ${node.by}` : node.text, depth);
      visit(node.children, depth + 1);
    }
  };
  visit(map.branches, 1);
  const lineH = 24;
  const height = PAD * 2 + rows.reduce((sum, r) => sum + r.lines.length * lineH + 6, 0);
  const canvas = document.createElement("canvas");
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  const ctx = context2d(canvas);
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = cssVar("--card");
  ctx.fillRect(0, 0, width, height);
  let y = PAD;
  for (const row of rows) {
    const x = PAD + row.depth * 28;
    if (row.node?.color) {
      ctx.fillStyle = cssVar(`--peta-${row.node.color}`);
      ctx.beginPath();
      ctx.arc(x - 10, y + 12, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = row.depth === 0 ? cssVar("--nila-pekat") : row.node ? cssVar("--foreground") : cssVar("--muted-foreground");
    ctx.font = `${row.bold ? "bold " : ""}${row.node || row.depth === 0 ? (row.depth === 0 ? 20 : 16) : 14}px ${font}`;
    for (const line of row.lines) {
      ctx.fillText(line, x, y + 17);
      y += lineH;
    }
    y += 6;
  }
  return canvas;
}

function download(canvas: HTMLCanvasElement, filename: string) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${filename}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }, "image/png");
}

/** Mencetak gambar saja: wadah cetak sementara, CSS `@media print` di globals.css menyembunyikan sisanya. */
function print(canvas: HTMLCanvasElement) {
  const holder = document.createElement("div");
  holder.setAttribute("data-cetak-ini", "");
  const image = document.createElement("img");
  image.src = canvas.toDataURL("image/png");
  image.alt = "";
  holder.appendChild(image);
  document.body.appendChild(holder);
  document.documentElement.setAttribute("data-cetak", "");
  const cleanup = () => {
    holder.remove();
    document.documentElement.removeAttribute("data-cetak");
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  image.decode().then(() => window.print(), () => window.print());
}

export function MapDownload({ source, filename }: { source: Source; filename: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function render(): Promise<HTMLCanvasElement | null> {
    if (source.kind === "mindmap") return mindMapToCanvas(source.map, { penting: t("Penting"), selesai: t("Selesai") });
    const svg = document.getElementById(source.containerId)?.querySelector("svg[role=group]");
    return svg instanceof SVGSVGElement ? svgToCanvas(svg) : null;
  }

  async function run(action: "png" | "pdf") {
    setBusy(true);
    setFailed(false);
    try {
      const canvas = await render();
      if (!canvas) throw new Error("peta belum siap");
      if (action === "png") download(canvas, filename);
      else print(canvas);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const button = "tap inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-nila-pekat disabled:opacity-60";
  return (
    <span className="inline-flex items-center gap-1">
      {busy && <Spinner className="size-3.5" />}
      <button type="button" className={button} onClick={() => void run("png")} disabled={busy} aria-label={t("Unduh gambar PNG")}>
        <Download aria-hidden="true" className="size-3.5" />
        PNG
      </button>
      <button type="button" className={button} onClick={() => void run("pdf")} disabled={busy} aria-label={t("Cetak atau simpan sebagai PDF")}>
        <Printer aria-hidden="true" className="size-3.5" />
        PDF
      </button>
      {failed && (
        <span role="alert" className="text-xs text-destructive">
          {t("Gagal membuat gambar.")}
        </span>
      )}
    </span>
  );
}
