<!-- project-kit:base:start -->
## Perlengkapan Claude (project-kit)

- Agent review ada di `.claude/agents/` (dari ECC, lisensi MIT di `.claude/ECC-LICENSE.txt`). Agent review hanya membaca & melapor.
- Sebelum push ke branch utama/deploy dan di akhir setiap fase: jalankan skill `release-gate` → `docs/RELEASE_REPORT.md`.
- Jangan pernah membuka, mencetak, atau meng-commit file rahasia (`.env*`, kunci, data pribadi).
<!-- project-kit:base:end -->

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

## Proyek: Record to Summary

Web app perekam sesi yang menghasilkan transkrip, summary berlapis, dan peta pengetahuan per brain.
Rencana lengkap ada di `docs/PLAN.md` dan menjadi acuan utama; baca bagian yang relevan sebelum mengerjakan fitur.

- Bahasa antarmuka dan summary: bahasa Indonesia.
- Fase dikerjakan berurutan sesuai `docs/PLAN.md` bagian 14. Fase ditutup setelah "Selesai jika" terpenuhi dan `release-gate` GO.
- Semua panggilan AI lewat `src/lib/ai/`; keluaran AI divalidasi Zod sebelum disimpan.
- Setiap tabel baru wajib punya Row Level Security dan tesnya (aturan di `docs/PLAN.md` bagian 6).
- Tabel baru tidak otomatis bisa diakses aplikasi: migrasinya harus memberi `GRANT` ke peran `app_user`. Kueri pengguna hanya lewat `withUser` (tulis) atau `readAsUser` (baca cepat lewat HTTP) di `src/lib/db/client.ts`; keduanya berpindah ke `app_user` dan menyetel `app.user_id`.
- Tes: `npm run check` (tipe, lint, unit) dan `npm run test:db` (hak akses terhadap Neon, butuh `.env.local`).
- Kalau keputusan berubah, perbarui `docs/PLAN.md` dulu, baru kodenya.
