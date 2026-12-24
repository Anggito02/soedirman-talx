# Panduan integrasi: menghubungkan aplikasi lain ke Soedirman-Talx

Panduan ini untuk pengembang aplikasi lain (web, server, atau aplikasi HP yang punya server) yang ingin:

- menghubungkan akun Soedirman-Talx penggunanya ("Hubungkan akun Soedirman-Talx");
- merekam lewat mikrofon perangkat lalu mengirim audionya ke Soedirman-Talx;
- membaca status pemrosesan dan **intisari** rekaman: Inti, poin kunci, dan mind map.

Rancangan dan keputusannya ada di [PLAN.md](PLAN.md) bagian 41. Daftar rute singkat ada di [API.md](API.md).
Spesifikasi mesin-terbaca selalu tersedia di `GET /api/v1/openapi.json` (OpenAPI 3.1), yang bisa dibuka di Swagger UI,
Postman, atau dipakai untuk membuat klien otomatis.

Alamat dasar produksi: `https://soedirman-talx.p3md.workers.dev`. Di contoh di bawah ditulis `$BASE`.

## Daftar isi

1. [Gambaran umum](#1-gambaran-umum)
2. [Mendaftarkan aplikasi](#2-mendaftarkan-aplikasi)
3. [Menghubungkan akun pengguna (OAuth 2.0 + PKCE)](#3-menghubungkan-akun-pengguna-oauth-20--pkce)
4. [Mengelola token](#4-mengelola-token)
5. [Merekam dan mengunggah audio](#5-merekam-dan-mengunggah-audio)
6. [Memantau status](#6-memantau-status)
7. [Membaca intisari](#7-membaca-intisari)
8. [Galat](#8-galat)
9. [Batas dan jatah](#9-batas-dan-jatah)
10. [Keamanan dan privasi](#10-keamanan-dan-privasi)
11. [Contoh lengkap (Node.js/TypeScript)](#11-contoh-lengkap-nodejstypescript)
12. [Pemecahan masalah](#12-pemecahan-masalah)

## 1. Gambaran umum

```mermaid
sequenceDiagram
  participant P as Pengguna
  participant A as Server aplikasi Anda
  participant S as Soedirman-Talx
  P->>A: "Hubungkan akun Soedirman-Talx"
  A->>P: alihkan ke /oauth/authorize (PKCE, state)
  P->>S: masuk, lihat izin, klik Izinkan
  S-->>A: redirect_uri?code=…&state=…
  A->>S: POST /api/oauth/token (secret + code_verifier)
  S-->>A: access_token + refresh_token
  A->>S: POST /api/v1/recordings
  loop selama merekam
    A->>S: PUT /api/v1/recordings/{id}/chunks/{seq}
  end
  A->>S: POST /api/v1/recordings/{id}/finish
  loop polling
    A->>S: GET /api/v1/recordings/{id}
  end
  A->>S: GET /api/v1/recordings/{id}/intisari
```

Prinsip yang perlu diketahui sejak awal:

- **Aplikasi bertindak atas nama penggunanya.** Setiap token terikat pada satu pengguna dan satu aplikasi.
- **Aplikasi hanya melihat rekaman yang dibuatnya sendiri** untuk pengguna itu, termasuk versi summary-nya di Team
  Brain. Rekaman lain milik pengguna tidak terbaca.
- **Rekaman masuk Main Brain pengguna** seperti rekaman biasa, dengan label "Direkam lewat {nama aplikasi}".
- **Pengguna bisa mencabut izin kapan saja** di Pengaturan → "Aplikasi terhubung". Token Anda langsung tidak berlaku.
- **Saat ini hanya untuk aplikasi yang punya server** (klien rahasia). `client_secret` tidak boleh ada di aplikasi HP,
  desktop, atau JavaScript di browser. Dukungan aplikasi tanpa server menyusul.

## 2. Mendaftarkan aplikasi

Pendaftaran dilakukan admin Soedirman-Talx dengan izin "Aplikasi API":

1. Masuk ke Soedirman-Talx, buka **Pengaturan → Buka halaman admin → Aplikasi API → Tambah aplikasi**.
2. Isi:
   - **Nama aplikasi**: tampil ke pengguna di halaman persetujuan;
   - **Keterangan** (opsional);
   - **Alamat redirect**: satu per baris, harus `https://` (atau `http://localhost` untuk pengembangan), tanpa `#`;
   - **Izin**: `recordings:write` (membuat rekaman) dan/atau `recordings:read` (membaca status dan intisari);
   - **Batas rekaman per hari** untuk semua pengguna aplikasi ini.
3. Simpan **Client ID** dan **secret** yang muncul. Secret hanya tampil sekali. Bila hilang, buat secret baru (yang
   lama langsung tidak berlaku).

Simpan secret di server Anda sebagai rahasia (variabel lingkungan atau penyimpan rahasia), jangan di repositori.

## 3. Menghubungkan akun pengguna (OAuth 2.0 + PKCE)

Soedirman-Talx memakai OAuth 2.0 *authorization code* dengan PKCE `S256` yang **wajib**.

### 3.1 Buat `code_verifier`, `code_challenge`, dan `state`

- `code_verifier`: string acak 43–128 karakter dari `A-Z a-z 0-9 - . _ ~`. Simpan di sesi pengguna.
- `code_challenge`: `BASE64URL(SHA-256(code_verifier))` tanpa `=`.
- `state`: string acak untuk melawan CSRF. Simpan di sesi pengguna, lalu cocokkan saat kembali.

### 3.2 Alihkan pengguna ke halaman persetujuan

```
GET $BASE/oauth/authorize
  ?response_type=code
  &client_id=<Client ID>
  &redirect_uri=<alamat redirect yang terdaftar, persis sama>
  &scope=recordings:write recordings:read
  &state=<state>
  &code_challenge=<code_challenge>
  &code_challenge_method=S256
```

Semua nilai di-encode sebagai parameter URL. `scope` dipisah spasi dan hanya boleh berisi izin yang terdaftar.

Yang terjadi di sisi Soedirman-Talx:

- pengguna yang belum masuk diminta masuk dulu, lalu kembali ke halaman ini;
- pengguna melihat nama aplikasi, keterangannya, dan izin yang diminta, lalu memilih **Izinkan** atau **Tolak**;
- `client_id` atau `redirect_uri` yang tidak dikenal hanya menampilkan halaman galat, tanpa mengalihkan ke mana pun.

### 3.3 Terima pengguna kembali di `redirect_uri`

| Hasil | Parameter |
|---|---|
| Diizinkan | `?code=stx_code_…&state=…` |
| Ditolak pengguna | `?error=access_denied&state=…` |
| Permintaan salah | `?error=invalid_scope`, `invalid_request`, atau `unsupported_response_type` |

Selalu periksa `state` sama dengan yang Anda simpan. Kode berlaku **10 menit** dan **sekali pakai**.

### 3.4 Tukar kode dengan token (dari server)

```bash
curl -X POST "$BASE/api/oauth/token" \
  -u "$CLIENT_ID:$CLIENT_SECRET" \
  -d grant_type=authorization_code \
  -d code="$CODE" \
  --data-urlencode redirect_uri="https://aplikasi.example.com/oauth/callback" \
  -d code_verifier="$CODE_VERIFIER"
```

Aplikasi masuk dengan `client_secret_basic` (header `Authorization: Basic`, seperti `-u` di atas) atau
`client_secret_post` (`client_id` dan `client_secret` di isian). Isian boleh `application/x-www-form-urlencoded` atau
JSON.

Jawaban:

```json
{
  "access_token": "stx_at_…",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "stx_rt_…",
  "scope": "recordings:read recordings:write"
}
```

`scope` di jawaban bisa lebih sempit dari yang diminta; pakai yang dijawab.

## 4. Mengelola token

| Token | Umur | Kegunaan |
|---|---|---|
| `access_token` (`stx_at_…`) | 1 jam | Header `Authorization: Bearer` untuk `/api/v1/…` |
| `refresh_token` (`stx_rt_…`) | 30 hari | Meminta pasangan token baru |

### 4.1 Memperbarui token

```bash
curl -X POST "$BASE/api/oauth/token" -u "$CLIENT_ID:$CLIENT_SECRET" \
  -d grant_type=refresh_token -d refresh_token="$REFRESH_TOKEN"
```

- **Token refresh diputar:** setiap dipakai, Anda menerima `refresh_token` baru dan yang lama langsung mati. Simpan yang
  baru sebelum memakai `access_token`-nya.
- **Jangan memakai token refresh lama.** Soedirman-Talx menganggapnya tanda pencurian token dan mencabut seluruh
  rangkaian token pengguna itu untuk aplikasi Anda. Pengguna harus menghubungkan akunnya lagi.
- Bila beberapa proses server Anda bisa me-refresh bersamaan, serialkan per pengguna (misalnya kunci di database Anda).

### 4.2 Mencabut token

Saat pengguna memutus hubungan dari sisi aplikasi Anda:

```bash
curl -X POST "$BASE/api/oauth/revoke" -u "$CLIENT_ID:$CLIENT_SECRET" -d token="$REFRESH_TOKEN"
```

Seluruh rangkaian token itu dicabut. Jawabannya selalu `200`, juga untuk token yang tidak dikenal (RFC 7009).

### 4.3 Kapan token berhenti berlaku

- kedaluwarsa (akses 1 jam, refresh 30 hari);
- pengguna mencabut izin di Pengaturan → "Aplikasi terhubung";
- admin menonaktifkan aplikasi Anda atau akun pengguna;
- admin mengurangi izin aplikasi: izin yang dicabut langsung hilang dari token yang sudah terbit.

Tanggapi `401 invalid_token` dengan mencoba refresh sekali; bila refresh juga gagal (`invalid_grant`), minta pengguna
menghubungkan akunnya lagi.

## 5. Merekam dan mengunggah audio

Alurnya: **buat rekaman → unggah potongan selama merekam → selesaikan**. Semua rute butuh scope `recordings:write`.

### 5.1 Membuat rekaman

```bash
curl -X POST "$BASE/api/v1/recordings" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: rapat-2026-12-24-ruang-3" \
  -d '{"title":"Rapat koordinasi","sessionType":"meeting","languageHint":"id","layout":"standalone"}'
```

| Kolom | Wajib | Keterangan |
|---|---|---|
| `title` | ya | 1–200 karakter |
| `sessionType` | tidak | `meeting`, `learning`, `interview`, atau `other` (bawaan). Menentukan bentuk summary dan mind map |
| `languageHint` | tidak | `id` (Indonesia), `jv` (Jawa), `su` (Sunda) |
| `recordedAt` | tidak | Waktu sesi sebenarnya, ISO 8601 dengan zona waktu |
| `layout` | tidak | `standalone` (bawaan) atau `stream`, lihat 5.2 |

Jawaban `201`: `{ "id": "…", "layout": "standalone", "status": "uploading" }`.

**`Idempotency-Key`** (disarankan): 1–100 karakter `A-Z a-z 0-9 . _ : -`. Bila koneksi putus dan Anda mengulang
permintaan dengan kunci yang sama, Anda mendapat rekaman yang sama, bukan rekaman ganda. Kunci berlaku per pengguna.

### 5.2 Memilih tata letak potongan

| `layout` | Isi tiap potongan | Kapan dipakai |
|---|---|---|
| `standalone` | Berkas audio utuh yang bisa diputar sendiri | Paling sederhana; wajib untuk bahasa Jawa dan Sunda |
| `stream` | Irisan berurutan dari **satu** berkas (potongan pertama memuat kepala berkas, berikutnya lanjutan) | Rekaman panjang berbahasa Indonesia, supaya label pembicara konsisten |

Bila `stream` tidak bisa dipakai (misalnya bahasa Jawa), server memakai `standalone`; selalu pakai `layout` dari
jawaban.

Saran praktis: potong tiap **5 menit**. Untuk `standalone`, biarkan potongan bertumpang-tindih sekitar 2 detik supaya
kata di perbatasan tidak terpotong.

### 5.3 Mengunggah potongan

```bash
curl -X PUT "$BASE/api/v1/recordings/$ID/chunks/0?startMs=0&endMs=300000" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: audio/webm" \
  --data-binary @potongan-0.webm
```

- `seq`: nomor potongan, mulai `0`, paling besar `500`.
- `startMs` dan `endMs`: posisi potongan pada lini waktu rekaman (milidetik). `endMs` boleh kosong bila belum diketahui.
- Isi permintaan: audio mentah, paling besar **25 MB**, dengan `Content-Length`.
- Jenis yang diterima: MP3, M4A/MP4/AAC, WAV, OGG, WebM, FLAC, AMR. Jenis dikenali dari **isi berkas**, bukan dari
  `Content-Type` atau nama berkas.
- **Aman diulang:** mengunggah ulang `seq` yang sama menimpa potongan sebelumnya. Bila unggahan gagal, kirim ulang.
- Jawaban: `204` tanpa isi.

Simpan potongan di perangkat sampai unggahannya berhasil, supaya rekaman tidak hilang saat sinyal putus.

### 5.4 Menyelesaikan rekaman

```bash
curl -X POST "$BASE/api/v1/recordings/$ID/finish" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"durationMs": 2712000}'
```

Jawaban `202`: `{ "id": "…", "status": "queued" }`. Pemrosesan berjalan di belakang; aplikasi Anda tidak perlu
menunggu. `finish` hanya berlaku sekali per rekaman.

## 6. Memantau status

```bash
curl "$BASE/api/v1/recordings/$ID" -H "Authorization: Bearer $ACCESS_TOKEN"
```

```json
{
  "id": "…",
  "title": "Rapat koordinasi",
  "status": "transcribing",
  "progress": "Mentranskripsi bagian 3 dari 9",
  "error": null,
  "stale": false,
  "durationMs": 2712000,
  "recordedAt": "2026-12-24T02:00:00.000Z",
  "hasSummary": false
}
```

| `status` | Arti | Yang dilakukan aplikasi |
|---|---|---|
| `uploading` | Menunggu potongan dan `finish` | Unggah, lalu `finish` |
| `queued` | Menunggu giliran transkripsi | Tunggu |
| `transcribing` | Sedang ditranskripsi | Tunggu |
| `transcribed` | Transkrip siap; summary menunggu pengguna | Lihat catatan di bawah |
| `summarizing` | Summary sedang disusun | Tunggu |
| `done` | Selesai; intisari tersedia | Ambil intisari |
| `failed` | Gagal; lihat `error` | Beri tahu pengguna |

- Selama diproses, jawaban membawa header **`Retry-After`** (detik). Ikuti jedanya; jangan polling lebih cepat dari
  15 detik.
- `stale: true` berarti pemrosesan macet. Pengguna bisa menekan "Proses ulang" di halaman rekaman.
- **Catatan `transcribed`:** summary hanya langsung disusun bila pengguna menyalakan **Pengaturan → Summary → Buat
  summary otomatis** (bawaannya mati, untuk menghemat jatah AI). Bila mati, rekaman berhenti di `transcribed` sampai
  pengguna menekan "Buat summary" di halaman rekamannya. Sarankan pengguna aplikasi Anda menyalakan pengaturan itu.

Daftar rekaman buatan aplikasi Anda untuk pengguna itu (terbaru dulu):

```bash
curl "$BASE/api/v1/recordings?limit=20" -H "Authorization: Bearer $ACCESS_TOKEN"
# halaman berikutnya: ?cursor=<nextCursor dari jawaban sebelumnya>
```

## 7. Membaca intisari

```bash
curl "$BASE/api/v1/recordings/$ID/intisari" -H "Authorization: Bearer $ACCESS_TOKEN"
```

```json
{
  "recording": {
    "id": "…", "title": "Rapat koordinasi", "sessionType": "meeting", "status": "done",
    "recordedAt": "2026-12-24T02:00:00.000Z", "durationMs": 2712000, "speakerCount": 4
  },
  "brain": { "id": "…", "name": "Main Brain", "type": "main" },
  "summaryCreatedAt": "2026-12-24T02:52:10.000Z",
  "inti": "Rapat menyepakati jadwal perbaikan jalan dusun …",
  "poinKunci": [
    { "teks": "Bu Sari mengusulkan pengecoran dimulai Senin.", "ms": 754000 }
  ],
  "mindMap": {
    "center": "Rapat koordinasi",
    "form": "rapat",
    "edited": false,
    "branches": [
      {
        "kind": "isu", "text": "Jadwal pengecoran", "ms": 700000,
        "children": [
          { "kind": "usulan", "text": "Mulai Senin", "ms": 754000, "by": "Bu Sari", "children": [] }
        ]
      }
    ]
  },
  "teamBrains": [{ "id": "…", "name": "Tim Desa", "hasSummary": true }]
}
```

- **`ms`** adalah awal bagian rekaman yang dirujuk (milidetik), atau `null`. Pakai untuk tombol "putar dari sini" di
  aplikasi Anda.
- **Nama pembicara** sudah diterapkan sesuai nama yang diberikan pengguna.
- **`mindMap`** adalah pohon; aplikasi Anda yang menggambar tampilannya. `edited: true` berarti pengguna sudah
  menyunting mind map itu, dan yang dikirim adalah hasil suntingannya.
- **`form`** menentukan arti `kind`:

| `form` | Bentuk | `kind` yang muncul |
|---|---|---|
| `dasar` | Topik → kalimat penjelasan | `topik`, `teks`, `tindak-lanjut` |
| `rapat` | Isu → usulan → pro/kontra, keputusan | `isu`, `usulan` (dengan `by`), `pro`, `kontra`, `keputusan`, `tindak-lanjut` |
| `interview` | Tema → kode → kutipan | `tema`, `kode`, `kutipan`, `perbedaan`, `teks` |
| `pembelajaran` | Topik → konsep → contoh | `topik`, `konsep`, `contoh`, `teks`, `tindak-lanjut` |

  Simpul bisa membawa `note` (catatan dari suntingan pengguna). Perlakukan `kind` yang tidak dikenal sebagai teks biasa.
- **Versi Team Brain:** `teamBrains` menampilkan Collective Brain yang memuat rekaman ini. Ambil versinya dengan
  `?brain=<id>`; versi yang `hasSummary: false` belum disusun.
- **Summary belum siap:** jawabannya `409 summary_unavailable` dengan `Retry-After`. Kembali ke polling status.

## 8. Galat

Rute `/api/v1/…` menjawab galat dengan format RFC 9457 (`Content-Type: application/problem+json`):

```json
{ "type": "about:blank", "title": "not_found", "status": 404, "code": "not_found", "detail": "Rekaman tidak ditemukan." }
```

Program Anda sebaiknya membaca **`code`** (stabil); `detail` untuk manusia dan bisa berubah.

| HTTP | `code` | Arti dan tindakan |
|---|---|---|
| 400 | `invalid_request` | Isian salah; perbaiki permintaan |
| 401 | `invalid_token` | Token tidak ada, kedaluwarsa, atau dicabut; refresh, lalu minta hubungkan ulang bila gagal |
| 403 | `insufficient_scope` | Token tidak punya izin rute ini; minta izin yang sesuai saat menghubungkan |
| 403 | `account_disabled` | Akun pengguna dinonaktifkan admin |
| 404 | `not_found` | Rekaman tidak ada, atau bukan buatan aplikasi Anda untuk pengguna ini |
| 409 | `conflict` | Mis. `finish` tanpa audio, atau rekaman sudah diproses |
| 409 | `already_finished` | Mengunggah potongan setelah `finish` |
| 409 | `summary_unavailable` | Intisari belum ada; tunggu |
| 411 | `length_required` | `Content-Length` tidak ada |
| 413 | `chunk_too_large`, `payload_too_large` | Potongan > 25 MB, atau total audio > 500 MB |
| 415 | `unsupported_media` | Isi potongan bukan audio yang didukung |
| 429 | `quota_exceeded` | Jatah harian pengguna habis |
| 429 | `app_quota_exceeded` | Jatah harian aplikasi Anda habis |

Endpoint OAuth (`/api/oauth/token`, `/api/oauth/revoke`) memakai format RFC 6749:
`{ "error": "invalid_grant", "error_description": "…" }` dengan `invalid_client` (401), `invalid_grant`,
`invalid_request`, dan `unsupported_grant_type` (400).

## 9. Batas dan jatah

| Batas | Nilai |
|---|---|
| Token akses / refresh | 1 jam / 30 hari (diputar) |
| Kode otorisasi | 10 menit, sekali pakai |
| Potongan | ≤ 25 MB, `seq` 0–500 |
| Total audio per rekaman | ≤ 500 MB, durasi ≤ 4 jam |
| Rekaman per pengguna per hari | 10 rekaman atau 5 jam audio (WIB), untuk semua cara merekam |
| Rekaman per aplikasi per hari | Diatur admin (bawaan 50), untuk semua pengguna aplikasi itu |
| Transkripsi | Satu rekaman per pengguna diproses bergiliran |
| Daftar rekaman | `limit` 1–50, bawaan 20 |

Jatah dihitung per hari menurut WIB dan tidak kembali bila rekaman dihapus.

## 10. Keamanan dan privasi

- **Secret dan token hanya di server Anda.** Jangan kirim ke browser atau aplikasi HP; jangan tulis ke log.
- **Simpan token refresh terenkripsi**, per pengguna, dan ganti dengan yang baru setiap refresh.
- **Selalu pakai `state` dan PKCE**, dan cocokkan `redirect_uri` persis dengan yang terdaftar.
- **Minta izin seperlunya.** Aplikasi yang hanya membaca intisari cukup `recordings:read`.
- **Persetujuan orang yang direkam.** Rekaman berisi suara orang sungguhan. Aplikasi Anda wajib memberi tahu dan
  meminta persetujuan orang yang direkam sebelum merekam, dan menghormati permintaan menghapus.
- **Data yang Anda terima** (transkrip tidak dikirim; intisari dan mind map ya) adalah data pribadi pengguna. Simpan
  seperlunya dan hapus bila pengguna memutus hubungan.

## 11. Contoh lengkap (Node.js/TypeScript)

Contoh minimal untuk server Node.js 20+ (tanpa pustaka tambahan). Sesuaikan penyimpanan sesi dan token dengan sistem
Anda.

```ts
import { createHash, randomBytes } from "node:crypto";

const BASE = "https://soedirman-talx.p3md.workers.dev";
const CLIENT_ID = process.env.STX_CLIENT_ID!;
const CLIENT_SECRET = process.env.STX_CLIENT_SECRET!;
const REDIRECT_URI = "https://aplikasi.example.com/oauth/callback";

const b64url = (buf: Buffer) => buf.toString("base64url");
const basicAuth = "Basic " + Buffer.from(`${encodeURIComponent(CLIENT_ID)}:${encodeURIComponent(CLIENT_SECRET)}`).toString("base64");

/** Langkah 1: buat alamat persetujuan; simpan verifier dan state di sesi pengguna. */
export function startConnect() {
  const verifier = b64url(randomBytes(48));
  const state = b64url(randomBytes(24));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const url = new URL("/oauth/authorize", BASE);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: "recordings:write recordings:read",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return { url: url.toString(), verifier, state };
}

async function tokenRequest(form: Record<string, string>) {
  const res = await fetch(`${BASE}/api/oauth/token`, {
    method: "POST",
    headers: { authorization: basicAuth, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${body.error}: ${body.error_description}`);
  return body as { access_token: string; refresh_token: string; expires_in: number; scope: string };
}

/** Langkah 2: di redirect_uri, cocokkan state lalu tukar kode. */
export async function finishConnect(params: URLSearchParams, saved: { verifier: string; state: string }) {
  if (params.get("state") !== saved.state) throw new Error("state tidak cocok");
  if (params.get("error")) throw new Error(`ditolak: ${params.get("error")}`);
  return tokenRequest({
    grant_type: "authorization_code",
    code: params.get("code") ?? "",
    redirect_uri: REDIRECT_URI,
    code_verifier: saved.verifier,
  });
}

/** Refresh: simpan refresh_token baru, karena yang lama langsung mati. */
export const refresh = (refreshToken: string) => tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });

async function api(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } });
  if (res.status === 204) return null;
  const body = await res.json();
  if (!res.ok) throw Object.assign(new Error(body.detail), { code: body.code, status: res.status });
  return body;
}

/** Langkah 3: rekam. `chunks` berisi potongan audio (mis. tiap 5 menit) beserta posisinya. */
export async function uploadRecording(
  token: string,
  title: string,
  chunks: Array<{ data: Buffer; startMs: number; endMs: number; type: string }>,
  key: string,
) {
  const rec = await api(token, "/api/v1/recordings", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ title, sessionType: "meeting", languageHint: "id" }),
  });
  for (const [seq, c] of chunks.entries()) {
    await api(token, `/api/v1/recordings/${rec.id}/chunks/${seq}?startMs=${c.startMs}&endMs=${c.endMs}`, {
      method: "PUT",
      headers: { "content-type": c.type },
      body: new Uint8Array(c.data),
    });
  }
  const durationMs = chunks.at(-1)?.endMs ?? null;
  await api(token, `/api/v1/recordings/${rec.id}/finish`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ durationMs }),
  });
  return rec.id as string;
}

/** Langkah 4: tunggu sampai selesai, lalu ambil intisari. */
export async function waitForIntisari(token: string, id: string) {
  for (;;) {
    const res = await fetch(`${BASE}/api/v1/recordings/${id}`, { headers: { authorization: `Bearer ${token}` } });
    const status = await res.json();
    if (status.status === "done") return api(token, `/api/v1/recordings/${id}/intisari`);
    if (status.status === "failed") throw new Error(status.error ?? "pemrosesan gagal");
    if (status.status === "transcribed") return null; // summary menunggu pengguna (lihat bagian 6)
    const wait = Number(res.headers.get("retry-after") ?? "30");
    await new Promise((r) => setTimeout(r, Math.max(wait, 15) * 1000));
  }
}
```

Untuk pemrosesan yang lama (rekaman berjam-jam), jangan menunggu di satu permintaan web. Jalankan `waitForIntisari`
di pekerjaan latar (antrean atau cron) dan simpan hasilnya.

## 12. Pemecahan masalah

| Gejala | Penyebab yang umum |
|---|---|
| Halaman persetujuan menampilkan "Permintaan izin tidak valid" | `client_id` salah, aplikasi dinonaktifkan, atau `redirect_uri` tidak sama persis dengan yang terdaftar (perhatikan garis miring di akhir dan `http`/`https`) |
| Kembali dengan `error=invalid_scope` | `scope` berisi izin yang tidak didaftarkan untuk aplikasi |
| Kembali dengan `error=invalid_request` | `code_challenge_method` bukan `S256`, atau `code_challenge` bukan 43 karakter base64url |
| `invalid_grant` saat tukar kode | Kode sudah dipakai, lewat 10 menit, `redirect_uri` berbeda, atau `code_verifier` tidak cocok |
| `invalid_grant` saat refresh | Token refresh lama dipakai lagi (rangkaian dicabut), izin dicabut pengguna, atau lewat 30 hari |
| `invalid_client` | Client ID atau secret salah, secret sudah dibuat ulang, atau aplikasi dinonaktifkan |
| Selalu `404` untuk rekaman | Rekaman dibuat aplikasi lain, atau token milik pengguna lain |
| `415 unsupported_media` | Isi potongan bukan audio; untuk `stream`, hanya potongan `0` yang dicek jenisnya |
| Rekaman berhenti di `transcribed` | "Buat summary otomatis" pengguna mati; pengguna perlu menekan "Buat summary" atau menyalakan pengaturannya |
| `429 app_quota_exceeded` | Batas rekaman harian aplikasi tercapai; minta admin menaikkannya atau coba besok (WIB) |
