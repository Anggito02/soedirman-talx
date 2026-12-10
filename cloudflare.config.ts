import { bindings, defineConfig, defineWorker, exports, triggers } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "soedirman-talx",
    entrypoint: "./src/worker.ts",
    compatibilityDate: "2026-11-13",
    compatibilityFlags: ["nodejs_compat"],
    // Pembersihan link berbagi yang kedaluwarsa, setiap hari 03.17 UTC (docs/PLAN.md bagian 27).
    triggers: [triggers.scheduled({ schedule: "17 3 * * *" })],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    exports: {
      // Alur pemrosesan rekaman (docs/PLAN.md bagian 8).
      RecordingPipeline: exports.workflow({ name: "soedirman-talx-pipeline" }),
      // Rekap suara (docs/PLAN.md bagian 20).
      RecapPipeline: exports.workflow({ name: "soedirman-talx-recap" }),
      // Summary tingkat brain (docs/PLAN.md bagian 14, Fase 2).
      BrainPipeline: exports.workflow({ name: "soedirman-talx-brain" }),
    },
    env: {
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
      // Workers AI: transkripsi, ekstraksi, summary, embedding.
      AI: bindings.ai({ dev: { remote: true } }),
      // Potongan audio rekaman.
      AUDIO: bindings.r2({ name: "soedirman-talx-audio" }),
      // Connection string Neon, diisi lewat secret (lihat .env.example).
      DATABASE_URL: bindings.secret(),
      // Neon Auth: alamat layanan login dan rahasia penanda tangan cookie sesi.
      NEON_AUTH_BASE_URL: bindings.secret(),
      NEON_AUTH_COOKIE_SECRET: bindings.secret(),
      // Transkripsi dengan pemisahan pembicara (docs/PLAN.md bagian 19).
      DEEPGRAM_API_KEY: bindings.secret(),
      // Model teks DeepSeek; kosong berarti Workers AI (docs/PLAN.md bagian 37).
      DEEPSEEK_API_KEY: bindings.secret(),
      // Suara rekap (docs/PLAN.md bagian 20).
      GEMINI_API_KEY: bindings.secret(),
      // Kunci enkripsi token link berbagi, 32 bita base64 (docs/PLAN.md bagian 31).
      SHARE_TOKEN_KEY: bindings.secret(),
      PIPELINE: bindings.workflow({
        name: "soedirman-talx-pipeline",
        worker: "soedirman-talx",
        exportName: "RecordingPipeline",
      }),
      RECAP: bindings.workflow({
        name: "soedirman-talx-recap",
        worker: "soedirman-talx",
        exportName: "RecapPipeline",
      }),
      BRAIN: bindings.workflow({
        name: "soedirman-talx-brain",
        worker: "soedirman-talx",
        exportName: "BrainPipeline",
      }),
    },
  }),
});
