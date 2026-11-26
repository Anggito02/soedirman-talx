import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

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
      // Semua panggilan AI wajib lewat src/lib/ai (docs/PLAN.md bagian 4).
      "no-restricted-imports": ["error", { patterns: [{ group: ["openai", "@google/*", "groq-sdk", "@anthropic-ai/*"], message: "Panggil AI lewat src/lib/ai." }] }],
    },
  },
);
