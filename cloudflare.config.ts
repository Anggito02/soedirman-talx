import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "record-to-summary",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-13",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
      // Workers AI: transkripsi, ekstraksi, summary, embedding.
      AI: bindings.ai({ dev: { remote: true } }),
      // Potongan audio rekaman.
      AUDIO: bindings.r2({ name: "record-to-summary-audio" }),
      // Connection string Neon, diisi lewat secret (lihat .env.example).
      DATABASE_URL: bindings.secret(),
    },
  }),
});
