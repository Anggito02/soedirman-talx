// Tipe Cloudflare (modul `cloudflare:workers`, `Env`, `R2Bucket`, dst.) dibuat oleh `vite build` ke
// `.cloudflare/types`, yang tidak di-commit. Pada mesin baru (mis. build otomatis Cloudflare) folder itu belum ada,
// sehingga `tsc` gagal sebelum build berjalan. Skrip ini membuatnya bila belum ada.
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".cloudflare/types/index.d.ts")) process.exit(0);
console.log("Tipe Cloudflare belum ada; menjalankan build untuk membuatnya...");
execSync("npm run build", { stdio: "inherit" });
if (!existsSync(".cloudflare/types/index.d.ts")) {
  console.error("Build selesai tetapi .cloudflare/types tidak terbentuk.");
  process.exit(1);
}
