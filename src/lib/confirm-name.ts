/**
 * Konfirmasi hapus di Zona berbahaya (docs/PLAN.md bagian 32): nama yang diketik dianggap sama bila hanya beda huruf
 * besar/kecil atau spasi. Isian kosong tidak pernah cocok.
 */
export function sameName(typed: string, name: string): boolean {
  const normal = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("id");
  return normal(typed) !== "" && normal(typed) === normal(name);
}
