/** Warna awan: token `--peta-1` sampai `--peta-8` di `globals.css`, dengan nilai sendiri di mode gelap (bagian 34). */
const CLOUD_COLOR_COUNT = 8;

/** Warna awan ke-`index`; awan "Lain-lain" (`index < 0`) memakai warna redup. */
export const cloudColor = (index: number) => (index < 0 ? "var(--muted-foreground)" : `var(--peta-${(index % CLOUD_COLOR_COUNT) + 1})`);
