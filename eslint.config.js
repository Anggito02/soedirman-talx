import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

/** Semua panggilan AI wajib lewat src/lib/ai (docs/PLAN.md bagian 4). */
const AI_ONLY_IN_LIB = { group: ["openai", "@google/*", "groq-sdk", "@anthropic-ai/*"], message: "Panggil AI lewat src/lib/ai." };

export default tseslint.config(
  { ignores: ["dist", ".vinext", ".cloudflare", ".next", "node_modules", "graphify-out", "db/migrations"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // Skrip Node di luar aplikasi (uji dan alat bantu).
  { files: ["**/*.mjs"], languageOptions: { globals: globals.node } },
  // Service worker ditulis tanpa build (docs/PLAN.md bagian 25).
  { files: ["public/sw.js"], languageOptions: { sourceType: "script", globals: globals.serviceworker } },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-explicit-any": "error",
      "no-restricted-imports": ["error", { patterns: [AI_ONLY_IN_LIB] }],
    },
  },
  // Rute API hanya memeriksa masukan dan menyusun balasan (docs/PLAN.md bagian 39).
  {
    files: ["src/app/api/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [AI_ONLY_IN_LIB, { group: ["drizzle-orm", "@/lib/db/*"], message: "Taruh kuerinya di src/lib/<bidang>/store.ts." }] },
      ],
    },
  },
);
