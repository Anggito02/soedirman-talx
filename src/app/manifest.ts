import type { MetadataRoute } from "next";

/**
 * Manifest aplikasi web supaya Soedirman-Talx bisa dipasang ke layar utama HP (docs/PLAN.md bagian 25). Ikon dibuat
 * dari tanda logo dengan `node scripts/make-icons.mjs`.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Soedirman-Talx",
    short_name: "Soedirman-Talx",
    description: "Rekam sesi, dapatkan ringkasan dan peta pengetahuannya.",
    lang: "id",
    start_url: "/beranda",
    scope: "/",
    display: "standalone",
    background_color: "#1e2a5e",
    theme_color: "#1e2a5e",
    categories: ["productivity", "education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Tekan lama ikon aplikasi (Android) untuk langsung ke Rekam atau Upload.
    shortcuts: [
      { name: "Rekam", short_name: "Rekam", url: "/rekam", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Upload", short_name: "Upload", url: "/unggah", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
