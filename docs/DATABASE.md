# Database

Neon Postgres dengan pgvector dan Row Level Security. Sumber kebenarannya `src/lib/db/schema.ts`; perubahan yang sudah
berlaku ada di `db/migrations/`. Diagram di bawah hanya memuat kolom yang penting untuk memahami hubungannya.

## 1. Akun, tim, dan brain

```mermaid
erDiagram
  direction LR
  profiles ||--o{ workspaces : membuat
  profiles ||--o{ workspace_members : ""
  workspaces ||--o{ workspace_members : ""
  profiles ||--o{ brains : memiliki
  workspaces |o--o{ brains : ""
  brains ||--o{ brain_members : ""
  profiles ||--o{ brain_members : ""
  brains ||--o{ brain_invites : ""
  profiles ||--o{ daily_usage : ""
  profiles ||--o| admin_roles : ""
  profiles |o--o{ api_clients : membuat
  profiles ||--o{ oauth_grants : mengizinkan
  api_clients ||--o{ oauth_grants : ""
  api_clients ||--o{ oauth_tokens : ""
  profiles {
    text id PK "sama dengan id Neon Auth"
    text name
    text locale
    boolean auto_summary
    jsonb recording_tabs "tab halaman rekaman"
    timestamptz disabled_at "diisi admin"
  }
  admin_roles {
    text user_id PK
    text level "superadmin, admin"
    text_array permissions "apps, users"
  }
  api_clients {
    uuid id PK
    text name
    text_array redirect_uris
    text_array scopes
    text secret_hash "SHA-256"
    text status "active, disabled"
    int daily_recording_limit
  }
  oauth_grants {
    text user_id PK
    uuid client_id PK
    text_array scopes
    timestamptz revoked_at
  }
  oauth_tokens {
    text token_hash PK "SHA-256"
    text kind "access, refresh"
    uuid family_id "rangkaian rotasi"
    timestamptz expires_at
    timestamptz revoked_at
  }
  brains {
    uuid id PK
    text owner_id FK
    enum type "main, private, collective"
    text name
    text context_summary
    jsonb summary_prefs "hanya Main Brain"
  }
  brain_members {
    uuid brain_id PK
    text user_id PK
    enum role "owner, editor, viewer"
  }
  brain_invites {
    uuid id PK
    text token_hash
    enum role
    timestamptz expires_at
    timestamptz revoked_at
  }
  daily_usage {
    text owner_id PK
    date day PK
    int recordings
    int ai_requests
  }
```

## 2. Rekaman dan hasilnya

```mermaid
erDiagram
  direction LR
  recordings ||--o{ recording_chunks : ""
  recordings ||--o{ transcript_segments : ""
  recordings ||--o{ recording_speakers : ""
  recordings ||--o{ extractions : ""
  recordings ||--o{ summaries : ""
  brains ||--o{ summaries : "versi per brain"
  recordings ||--o{ brain_recordings : ""
  brains ||--o{ brain_recordings : ""
  recordings ||--o| recaps : ""
  recordings ||--o{ summary_jobs : ""
  recordings |o--o{ usage_log : ""
  recordings {
    uuid id PK
    text owner_id FK
    text title
    enum session_type
    enum status
    enum layout "stream, standalone"
    int duration_ms
    text progress
    timestamptz summary_requested_at
  }
  recording_chunks {
    uuid recording_id PK
    int seq PK
    text r2_key
    int start_ms
    int end_ms
  }
  transcript_segments {
    uuid recording_id PK
    int seq PK "nomor rujukan sumber"
    int start_ms
    int speaker
    text text
    text edited_text
  }
  recording_speakers {
    uuid recording_id PK
    int speaker PK
    text name
    jsonb summary
  }
  extractions {
    uuid recording_id PK
    int part_seq PK
    jsonb data
  }
  summaries {
    uuid id PK
    uuid recording_id FK
    uuid brain_id FK
    jsonb layers "lima lapis dan khusus"
    jsonb quality
  }
  summary_jobs {
    uuid recording_id PK
    uuid brain_id PK
    enum status
  }
  recaps {
    uuid recording_id PK
    jsonb script
    text r2_key
  }
  usage_log {
    uuid id PK
    text stage
    text model
    int input_tokens
    int audio_ms
  }
```

## 3. Pengetahuan brain, peta, dan berbagi

```mermaid
erDiagram
  direction LR
  brains ||--o| brain_summaries : ""
  brains ||--o{ concepts : ""
  brains ||--o{ relations : ""
  concepts ||--o{ relations : "asal dan tujuan"
  concepts ||--o{ concept_recordings : ""
  recordings ||--o{ concept_recordings : ""
  brains ||--o{ glossary_terms : ""
  recordings ||--o| recording_embeddings : ""
  recordings ||--o{ link_suggestions : ""
  brains ||--o{ link_suggestions : ""
  recordings ||--o{ map_edits : ""
  brains ||--o{ map_edits : ""
  map_edits ||--o{ map_edit_versions : "10 terakhir"
  recordings ||--o{ share_links : ""
  brains |o--o{ share_links : ""
  recordings |o--o{ feedback : ""
  brains |o--o{ feedback : ""
  brain_summaries {
    uuid brain_id PK
    jsonb layers
    jsonb recording_ids
    enum status
  }
  concepts {
    uuid id PK
    text name
    text definition
    vector embedding
  }
  relations {
    uuid from_concept FK
    uuid to_concept FK
    text label
    int support
  }
  map_edits {
    uuid id PK
    enum kind "mindmap, concept"
    jsonb doc
    int version
    text locked_by
    timestamptz lock_expires_at
  }
  share_links {
    uuid id PK
    text token_hash
    text token_ciphertext
    jsonb snapshot
    timestamptz expires_at
    int view_count
  }
  link_suggestions {
    uuid id PK
    text reason
    enum status "pending, accepted, rejected"
  }
```

Menghapus rekaman ikut menghapus semua turunannya, kecuali `usage_log` yang disimpan tanpa rujukan rekaman. Audio di R2
dihapus oleh rute `DELETE /api/recordings/[id]`.

**Admin (bagian 41).** `admin_roles` hanya bisa dibaca baris sendiri dan tidak bisa ditulis aplikasi; perubahannya
lewat `admin_grant` dan `admin_revoke`. Superadmin diisi lewat `scripts/set-superadmin.mjs`. `api_clients` hanya untuk
admin dengan izin `apps`.

**OAuth (bagian 41.2).** `oauth_codes` dan `oauth_tokens` tidak bisa dibaca atau ditulis aplikasi sama sekali, dan
`oauth_grants` hanya bisa dibaca baris sendiri. Semua perubahan lewat fungsi `oauth_*`. Yang disimpan hanya hash
SHA-256 kode dan token.

**API v1 (bagian 41.3).** `recordings.client_id` mencatat aplikasi pembuat rekaman (`null` untuk rekaman dari web)
dan `recordings.client_request_id` kunci idempotennya (unik per aplikasi dan pemilik). `api_client_usage` menghitung
rekaman baru per aplikasi per hari; tidak bisa dibaca atau ditulis aplikasi langsung. Aplikasi hanya membaca rekaman dengan
`client_id` miliknya, di atas Row Level Security pemilik rekaman.

## 4. Cara mengakses

```mermaid
flowchart TD
  butuh{"Apa yang dibutuhkan?"}
  butuh -->|"Hanya membaca"| read["readAsUser<br/>satu permintaan HTTP, hanya baca"]
  butuh -->|"Menulis"| write["withUser<br/>transaksi lewat WebSocket"]
  butuh -->|"Tanpa login"| anon["callAsAnonymous<br/>hanya fungsi publik"]
  read --> peran["Peran app_user dan<br/>app.user_id disetel lewat set_app_user<br/>(akun nonaktif ditolak)"]
  write --> peran
  anon --> tanpa["Peran app_user tanpa identitas:<br/>RLS menolak semua baris"]
  peran --> rls["Row Level Security<br/>menyaring baris"]
  tanpa --> fn["open_share_link<br/>purge_share_links"]
```

- **Peran koneksi melewati RLS.** Karena itu kueri pengguna tidak pernah dijalankan langsung; selalu lewat fungsi di
  `src/lib/db/client.ts`.
- **Hasil `readAsUser` belum bertipe**, jadi selalu diperiksa dengan Zod. Untuk satu baris pakai `firstRow`: `null`
  berarti barisnya tidak ada, dan baris yang bentuknya salah melempar galat.
- **Fungsi `SECURITY DEFINER`** dipakai untuk hal yang tidak bisa ditulis sebagai aturan baris:

| Fungsi | Kegunaan |
|---|---|
| `brain_role`, `can_read_brain`, `can_edit_brain`, `is_brain_owner` | Peran pengguna di sebuah brain |
| `recording_shared_with_me`, `recording_in_brain` | Akses rekaman lewat Collective Brain |
| `peek_brain_invite`, `accept_brain_invite` | Undangan |
| `remove_recording_from_brain`, `forget_recording` | Membersihkan turunan rekaman |
| `open_share_link`, `purge_share_links` | Link berbagi |
| `set_app_user` | Menyetel `app.user_id` untuk `readAsUser` dan `withUser`, dan menolak akun nonaktif (SQLSTATE `UA403`) |
| `admin_can` | Izin admin (`apps`, `users`, `superadmin`); dipakai kebijakan `api_clients` |
| `admin_users`, `admin_set_user_disabled` | Daftar pengguna untuk admin (tanpa isi rekaman) dan menonaktifkan akun |
| `admin_list_admins`, `admin_grant`, `admin_revoke` | Mengelola admin, khusus superadmin |
| `oauth_client_info`, `oauth_authorize` | Keterangan publik aplikasi; persetujuan pengguna dan kode otorisasi |
| `oauth_exchange_code`, `oauth_refresh`, `oauth_revoke_token` | Endpoint token: memeriksa secret, PKCE, redirect, masa berlaku; memutar refresh dan mencabut rangkaian yang dipakai ulang |
| `oauth_resolve_access` | Pemilik token akses yang masih sah (untuk API v1) |
| `oauth_my_grants`, `oauth_revoke_grant` | "Aplikasi terhubung" di Pengaturan |
| `api_client_take_quota`, `api_client_name` | Mengambil satu jatah harian aplikasi secara atomik (`api_client_usage`); nama aplikasi untuk label sumber rekaman |
| `purge_oauth` | Pembersihan harian (Cron): kode dan token OAuth yang kedaluwarsa lebih dari sehari |

## 5. Mengubah skema

1. Ubah `src/lib/db/schema.ts`, termasuk aturan RLS-nya.
2. `npm run db:generate`, lalu baca SQL yang dihasilkan.
3. Untuk tabel baru, tambahkan `GRANT` ke `app_user` di migrasinya. Tanpa itu aplikasi tidak bisa mengaksesnya.
4. Tulis tes hak akses di `tests/db/`: pemilik, anggota, dan orang luar.
5. Jalankan migrasi dengan `node --env-file=.env.local node_modules/drizzle-kit/bin.cjs migrate`.
6. Jalankan `npm run test:db`.

**Database lokal dan produksi adalah database yang sama.** Migrasi langsung berlaku di produksi, jadi hanya boleh
menambah dan tidak boleh merusak kode yang sedang berjalan.
