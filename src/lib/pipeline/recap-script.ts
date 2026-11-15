import { stripCitations, type RecapScript } from "./schemas";

/** Naskah dirapikan: tanpa penanda sumber, paragraf kosong dibuang, panjang dibatasi. */
export function cleanScript(script: RecapScript): RecapScript {
  const paragraf = script.paragraf
    .map((p) => stripCitations(p).replace(/[*_#`]/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 8)
    .map((p) => p.slice(0, 1500));
  return { paragraf };
}
