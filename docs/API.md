# Rute API

Semua rute ada di `src/app/api/`. Kecuali disebut lain, rute butuh login dan membalas 401 untuk tamu.

- Isi permintaan dan balasan berupa JSON; galat berbentuk `{ "error": "pesan" }` dalam bahasa Indonesia.
- Data yang tidak boleh dilihat dibalas 404, sama seperti data yang tidak ada.
- **Jatah** berarti rute itu memakai batas harian dan bisa membalas 429.

## Rekaman

| Rute | Kegunaan | Catatan |
|---|---|---|
| `POST /api/recordings` | Membuat rekaman kosong | Jatah rekaman; membalas `id` dan `layout` |
| `GET /api/recordings/[id]` | Status pemrosesan | Dipanggil halaman tiap 5 detik |
| `DELETE /api/recordings/[id]` | Menghapus rekaman, audio, dan turunannya | |
| `PUT /api/recordings/[id]/chunks/[seq]` | Meng-upload satu potongan | Isi berupa audio; `startMs` dan `endMs` di query; aman diulang |
| `POST /api/recordings/[id]/finish` | Menutup upload dan memulai pemrosesan | Hanya sekali; 413 bila total di atas 500 MB |
| `POST /api/recordings/[id]/retry` | Memproses ulang yang gagal atau macet | Jatah AI |
| `GET /api/recordings/[id]/audio` | Memutar rekaman satu aliran | Mendukung Range |
| `GET /api/recordings/[id]/chunks/[seq]/audio` | Memutar satu potongan | Mendukung Range |

## Hasil olahan

| Rute | Kegunaan | Catatan |
|---|---|---|
| `POST /api/recordings/[id]/summary` | "Buat summary" atau susun ulang | Jatah AI hanya untuk susun ulang |
| `POST /api/recordings/[id]/format` | Menyusun atau memperbarui bagian khusus | Jatah AI; memanggil AI langsung |
| `PATCH /api/recordings/[id]/segments/[seq]` | Mengoreksi satu segmen transkrip | |
| `GET /api/recordings/[id]/speakers/[speaker]` | Ucapan satu pembicara untuk tab Pembicara (juga anggota Collective Brain) | |
| `PATCH /api/recordings/[id]/speakers/[speaker]` | Memberi nama pembicara | |
| `POST /api/recordings/[id]/peta` | Menyunting mind map dan peta konsep | Dibedakan `aksi`: `kunci`, `perpanjang`, `lepas`, `simpan`, `ambil-alih`, `riwayat`, `buka-versi` |
| `GET`, `POST /api/recordings/[id]/recap` | Status; membuat rekap suara | POST: jatah AI |
| `GET /api/recordings/[id]/recap/audio` | Memutar atau mengunduh rekap | Mendukung Range |
| `PUT`, `DELETE /api/recordings/[id]/feedback` | Menilai summary rekaman | |

## Berbagi dan saran

| Rute | Kegunaan | Catatan |
|---|---|---|
| `GET`, `POST /api/recordings/[id]/shares` | Daftar link aktif; membuat link | |
| `GET`, `DELETE /api/shares/[id]` | Mengambil token untuk disalin; mencabut link | |
| `POST /api/recordings/[id]/suggestions` | Mencari saran koneksi | Jatah AI; memanggil AI langsung |
| `PATCH /api/suggestions/[id]` | Menerima atau menolak saran | |

## Brain

| Rute | Kegunaan | Catatan |
|---|---|---|
| `GET`, `POST /api/brains` | Daftar; membuat brain | |
| `PATCH`, `DELETE /api/brains/[id]` | Mengubah; menghapus brain | |
| `GET`, `POST /api/brains/[id]/summary` | Status; menyusun summary brain | POST: jatah AI |
| `PUT /api/brains/[id]/prefs` | Preferensi summary | Hanya Main Brain |
| `GET /api/brains/[id]/search` | Mencari di transkrip, judul, dan konsep | |
| `PUT`, `DELETE /api/brains/[id]/recordings/[recordingId]` | Memasukkan; mengeluarkan rekaman | Hanya pemilik rekaman yang bisa memasukkan |
| `GET`, `POST /api/brains/[id]/recordings/[recordingId]/summary` | Status; menyusun versi brain | POST: jatah AI |
| `GET`, `POST /api/brains/[id]/glossary` | Daftar; menambah istilah | |
| `PATCH`, `DELETE /api/brains/[id]/glossary/[termId]` | Mengubah; menghapus istilah | |
| `POST /api/brains/[id]/invites` | Membuat link undangan | Hanya pemilik brain |
| `DELETE /api/brains/[id]/invites/[inviteId]` | Mencabut undangan | |
| `PATCH`, `DELETE /api/brains/[id]/members/[userId]` | Mengubah peran; mengeluarkan anggota atau keluar sendiri | |
| `PUT`, `DELETE /api/brains/[id]/feedback` | Menilai summary brain | |
| `POST /api/invites/accept` | Menerima undangan | |

## Akun dan sistem

| Rute | Kegunaan | Login |
|---|---|---|
| `/api/auth/[...path]` | Meneruskan permintaan login ke Neon Auth | Tidak |
| `GET /api/sesi/segarkan` | Memperbarui cookie sesi lalu kembali ke halaman asal | Tidak |
| `POST /api/pengaturan/bahasa` | Menyimpan bahasa antarmuka | Ya |
| `POST /api/pengaturan/summary` | Menyalakan atau mematikan summary otomatis | Ya |
| `POST /api/pengaturan/tab-rekaman` | Menyalakan atau mematikan tab halaman rekaman | Ya |
| `DELETE /api/pengaturan/aplikasi/[clientId]` | Mencabut izin aplikasi terhubung beserta semua tokennya | Ya |
| `GET /api/health` | Pemeriksaan hidup | Tidak |

## Admin

Semua butuh login. Izinnya dijaga database: tanpa izin yang sesuai jawabannya 403 atau 404 (`docs/PLAN.md` bagian 41).

| Rute | Kegunaan | Izin |
|---|---|---|
| `POST /api/admin/aplikasi` | Mendaftarkan aplikasi; secret dikembalikan sekali | `apps` |
| `PATCH /api/admin/aplikasi/[id]` | Mengubah aplikasi, atau `{ active }` untuk menyalakan dan menonaktifkan | `apps` |
| `POST /api/admin/aplikasi/[id]/secret` | Membuat secret baru; yang lama langsung tidak berlaku | `apps` |
| `PATCH /api/admin/pengguna/[id]` | `{ disabled }`: menonaktifkan atau mengaktifkan akun | `users` |
| `POST /api/admin/admin` | Mengangkat admin atau mengubah izinnya lewat email | superadmin |
| `DELETE /api/admin/admin/[id]` | Mencabut peran admin | superadmin |

Akun yang dinonaktifkan mendapat 403 "Akun ini dinonaktifkan admin." dari semua rute yang butuh login.

## OAuth

Server otorisasi OAuth 2.0 untuk aplikasi lain (`docs/PLAN.md` bagian 41.2). Semua balasan memakai `no-store`.

| Rute | Kegunaan | Masuk dengan |
|---|---|---|
| `GET /oauth/authorize` | Halaman persetujuan. Parameter: `response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`, `code_challenge`, `code_challenge_method=S256` | Sesi pengguna |
| `POST /api/oauth/authorize` | Jawaban "Izinkan" atau "Tolak" dari halaman persetujuan; hanya dari situs sendiri (`Origin`) | Sesi pengguna |
| `POST /api/oauth/token` | `grant_type=authorization_code` (`code`, `redirect_uri`, `code_verifier`) atau `refresh_token` | `client_secret_basic` atau `client_secret_post` |
| `POST /api/oauth/revoke` | Mencabut token beserta rangkaiannya (RFC 7009); token tak dikenal tetap 200 | `client_secret_basic` atau `client_secret_post` |

Contoh menukar kode:

```http
POST /api/oauth/token
Authorization: Basic base64(client_id:client_secret)
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code&code=stx_code_…&redirect_uri=https%3A%2F%2Faplikasi.example.com%2Fcallback&code_verifier=…
```

Jawaban: `{ "access_token": "stx_at_…", "token_type": "Bearer", "expires_in": 3600, "refresh_token": "stx_rt_…", "scope": "recordings:read" }`.
Galat mengikuti RFC 6749: `invalid_client` (401), `invalid_grant`, `invalid_request`, `unsupported_grant_type` (400).

## API v1 untuk aplikasi lain

Butuh token akses OAuth di `Authorization: Bearer stx_at_…` (`docs/PLAN.md` bagian 41.3). Aplikasi hanya melihat
rekaman yang dibuatnya sendiri. Spesifikasi lengkap: `GET /api/v1/openapi.json` (OpenAPI 3.1, publik). Panduan
langkah demi langkah untuk pengembang aplikasi lain: [INTEGRASI-API.md](INTEGRASI-API.md).

| Rute | Scope | Kegunaan |
|---|---|---|
| `POST /api/v1/recordings` | `recordings:write` | Membuat rekaman; `Idempotency-Key` membuat percobaan ulang aman |
| `PUT /api/v1/recordings/{id}/chunks/{seq}` | `recordings:write` | Mengunggah satu potongan audio (`?startMs=&endMs=`), paling besar 25 MB |
| `POST /api/v1/recordings/{id}/finish` | `recordings:write` | Menutup unggahan dan memulai pemrosesan (202) |
| `GET /api/v1/recordings` | `recordings:read` | Daftar rekaman buatan aplikasi ini (`?limit=`, `?cursor=`) |
| `GET /api/v1/recordings/{id}` | `recordings:read` | Status dan kemajuan; `Retry-After` selama diproses |
| `GET /api/v1/recordings/{id}/intisari` | `recordings:read` | Data rekaman, Inti, poin kunci, mind map; `?brain=` untuk versi Team Brain |
| `GET /api/v1/openapi.json` | — | Spesifikasi OpenAPI |

Galat memakai RFC 9457 (`application/problem+json`) dengan `code` stabil: `invalid_token` (401), `insufficient_scope`
(403), `not_found` (404), `conflict` (409), `summary_unavailable` (409), `payload_too_large` (413), `unsupported_media`
(415), `quota_exceeded` dan `app_quota_exceeded` (429).
