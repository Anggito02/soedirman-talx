// Entri Worker: aplikasi web dari vinext, ditambah kelas Workflow untuk pemrosesan rekaman dan tugas terjadwal.
import { env } from "cloudflare:workers";
import app from "vinext/server/fetch-handler";
import { withSecurityHeaders } from "@/lib/security/headers";
import { purgeOAuth } from "@/lib/oauth/store";
import { purgeShareLinks } from "@/lib/share/store";

export { RecordingPipeline } from "@/lib/pipeline/workflow";
export { RecapPipeline } from "@/lib/pipeline/recap";
export { BrainPipeline } from "@/lib/pipeline/brain";

export default {
  fetch: async (request, workerEnv, ctx) => withSecurityHeaders(await app.fetch(request, workerEnv, ctx)),
  /**
   * Cron Trigger harian: hapus link berbagi yang kedaluwarsa atau dicabut (docs/PLAN.md bagian 27), dan kode serta
   * token OAuth yang sudah kedaluwarsa (bagian 41.2).
   */
  async scheduled(_controller: ScheduledController, _env: unknown, ctx: ExecutionContext) {
    const databaseUrl = env.DATABASE_URL;
    if (!databaseUrl) return;
    ctx.waitUntil(
      purgeShareLinks(databaseUrl).then(
        (n) => console.log("link berbagi dibersihkan", { n }),
        (cause: unknown) => console.error("pembersihan link berbagi gagal", { error: cause instanceof Error ? cause.message : "unknown" }),
      ),
    );
    ctx.waitUntil(
      purgeOAuth(databaseUrl).then(
        (n) => console.log("kode dan token OAuth dibersihkan", { n }),
        (cause: unknown) => console.error("pembersihan OAuth gagal", { error: cause instanceof Error ? cause.message : "unknown" }),
      ),
    );
  },
} satisfies ExportedHandler;
