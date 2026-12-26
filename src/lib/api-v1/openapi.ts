import { z } from "zod";
import { createRecordingBody, finishRecordingBody } from "./schemas";

/**
 * Spesifikasi OpenAPI 3.1 untuk API v1 (docs/PLAN.md bagian 41.3). Isian permintaan diturunkan dari skema Zod yang
 * dipakai rute, jadi dokumen dan validasinya tidak bisa berbeda.
 */

const bodySchema = (schema: z.ZodType) => z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });

const problem = {
  type: "object",
  required: ["status", "code", "detail"],
  properties: {
    type: { type: "string" },
    title: { type: "string" },
    status: { type: "integer" },
    code: { type: "string", description: "Kode galat yang stabil, misalnya invalid_token atau not_found" },
    detail: { type: "string" },
  },
};

const problemResponse = (description: string) => ({ description, content: { "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } } } });

const common401 = { "401": problemResponse("Token akses tidak ada, kedaluwarsa, atau dicabut (invalid_token)") };
const common403 = { "403": problemResponse("Token tidak punya scope yang dibutuhkan (insufficient_scope)") };
const common404 = { "404": problemResponse("Rekaman tidak ada atau bukan buatan aplikasi ini (not_found)") };

const idParam = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };

export function openApiDocument(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Soedirman-Talx API",
      version: "1.0.0",
      description:
        "Merekam dari aplikasi lain dan membaca intisari rekaman atas izin pengguna. Token akses didapat lewat OAuth 2.0 " +
        "authorization code dengan PKCE S256. Aplikasi hanya melihat rekaman yang dibuatnya sendiri.",
    },
    servers: [{ url: origin }],
    security: [{ oauth2: [] }],
    components: {
      securitySchemes: {
        oauth2: {
          type: "oauth2",
          flows: {
            authorizationCode: {
              authorizationUrl: `${origin}/oauth/authorize`,
              tokenUrl: `${origin}/api/oauth/token`,
              refreshUrl: `${origin}/api/oauth/token`,
              scopes: { "recordings:write": "Membuat rekaman", "recordings:read": "Membaca status dan intisari rekaman" },
            },
          },
        },
      },
      schemas: {
        Problem: problem,
        CreateRecording: bodySchema(createRecordingBody),
        FinishRecording: bodySchema(finishRecordingBody),
        RecordingItem: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            title: { type: "string" },
            status: { type: "string", enum: ["uploading", "queued", "transcribing", "transcribed", "summarizing", "done", "failed"] },
            sessionType: { type: "string" },
            durationMs: { type: ["integer", "null"] },
            recordedAt: { type: "string", format: "date-time" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        RecordingStatus: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            title: { type: "string" },
            status: { type: "string" },
            progress: { type: ["string", "null"], description: "Tahap yang sedang dikerjakan, untuk ditampilkan" },
            error: { type: ["string", "null"] },
            stale: { type: "boolean", description: "Pemrosesan macet" },
            durationMs: { type: ["integer", "null"] },
            recordedAt: { type: "string", format: "date-time" },
            hasSummary: { type: "boolean" },
          },
        },
        MindMapNode: {
          type: "object",
          required: ["kind", "text", "ms", "children"],
          properties: {
            kind: { type: "string", description: "topik, teks, tindak-lanjut, isu, usulan, pro, kontra, keputusan, tema, kode, kutipan, konsep, contoh, perbedaan" },
            text: { type: "string" },
            ms: { type: ["integer", "null"], description: "Awal bagian rekaman yang dirujuk" },
            by: { type: "string", description: "Pengusul (usulan rapat)" },
            note: { type: "string", description: "Catatan dari suntingan pengguna" },
            children: { type: "array", items: { $ref: "#/components/schemas/MindMapNode" } },
          },
        },
        Intisari: {
          type: "object",
          properties: {
            recording: {
              type: "object",
              properties: {
                id: { type: "string", format: "uuid" },
                title: { type: "string" },
                sessionType: { type: "string" },
                status: { type: "string" },
                recordedAt: { type: "string", format: "date-time" },
                durationMs: { type: ["integer", "null"] },
                speakerCount: { type: "integer" },
              },
            },
            brain: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, type: { type: "string", enum: ["main", "collective"] } } },
            summaryCreatedAt: { type: "string", format: "date-time" },
            inti: { type: "string" },
            poinKunci: { type: "array", items: { type: "object", properties: { teks: { type: "string" }, ms: { type: ["integer", "null"] } } } },
            mindMap: {
              type: "object",
              properties: {
                center: { type: "string" },
                form: { type: "string", enum: ["dasar", "rapat", "interview", "pembelajaran"] },
                edited: { type: "boolean", description: "Mind map hasil suntingan pengguna" },
                branches: { type: "array", items: { $ref: "#/components/schemas/MindMapNode" } },
              },
            },
            teamBrains: {
              type: "array",
              description: "Team Brain (Collective Brain) yang memuat rekaman ini; pakai id-nya di ?brain=",
              items: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, hasSummary: { type: "boolean" } } },
            },
          },
        },
      },
    },
    paths: {
      "/api/v1/recordings": {
        post: {
          summary: "Membuat rekaman",
          security: [{ oauth2: ["recordings:write"] }],
          parameters: [
            { name: "Idempotency-Key", in: "header", required: false, schema: { type: "string", pattern: "^[A-Za-z0-9._:-]{1,100}$" }, description: "Percobaan ulang dengan kunci yang sama mengembalikan rekaman yang sama" },
          ],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateRecording" } } } },
          responses: {
            "201": {
              description: "Rekaman dibuat; unggah audio lalu panggil finish",
              content: { "application/json": { schema: { type: "object", properties: { id: { type: "string" }, layout: { type: "string" }, status: { type: "string" } } } } },
            },
            "400": problemResponse("Isian tidak sah (invalid_request)"),
            ...common401,
            ...common403,
            "429": problemResponse("Batas harian pengguna (quota_exceeded) atau aplikasi (app_quota_exceeded) tercapai"),
          },
        },
        get: {
          summary: "Daftar rekaman buatan aplikasi ini",
          security: [{ oauth2: ["recordings:read"] }],
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
            { name: "cursor", in: "query", schema: { type: "string" }, description: "nextCursor dari jawaban sebelumnya" },
          ],
          responses: {
            "200": {
              description: "Terbaru dulu",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { items: { type: "array", items: { $ref: "#/components/schemas/RecordingItem" } }, nextCursor: { type: ["string", "null"] } },
                  },
                },
              },
            },
            ...common401,
            ...common403,
          },
        },
      },
      "/api/v1/recordings/{id}": {
        get: {
          summary: "Status dan kemajuan rekaman",
          security: [{ oauth2: ["recordings:read"] }],
          parameters: [idParam],
          responses: {
            "200": {
              description: "Selama diproses, header Retry-After menyarankan jeda polling (detik)",
              content: { "application/json": { schema: { $ref: "#/components/schemas/RecordingStatus" } } },
            },
            ...common401,
            ...common403,
            ...common404,
          },
        },
      },
      "/api/v1/recordings/{id}/chunks/{seq}": {
        put: {
          summary: "Mengunggah satu potongan audio",
          description:
            "Isi permintaan adalah audio mentah (MP3, M4A, WAV, OGG, WebM, FLAC, AMR, atau MP4), paling besar 25 MB, dengan " +
            "Content-Length. Potongan bernomor sama ditimpa, jadi aman diulang. Untuk layout stream, potongan setelah yang " +
            "pertama adalah lanjutan berkas yang sama.",
          security: [{ oauth2: ["recordings:write"] }],
          parameters: [
            idParam,
            { name: "seq", in: "path", required: true, schema: { type: "integer", minimum: 0, maximum: 500 } },
            { name: "startMs", in: "query", schema: { type: "integer", minimum: 0 }, description: "Awal potongan pada lini waktu rekaman" },
            { name: "endMs", in: "query", schema: { type: "integer", minimum: 0 } },
          ],
          requestBody: { required: true, content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
          responses: {
            "204": { description: "Tersimpan" },
            "409": problemResponse("Rekaman sudah selesai di-upload"),
            "411": problemResponse("Content-Length tidak ada"),
            "413": problemResponse("Potongan terlalu besar"),
            "415": problemResponse("Jenis audio tidak didukung"),
            ...common401,
            ...common403,
            ...common404,
          },
        },
      },
      "/api/v1/recordings/{id}/finish": {
        post: {
          summary: "Menutup unggahan dan memulai pemrosesan",
          security: [{ oauth2: ["recordings:write"] }],
          parameters: [idParam],
          requestBody: { required: false, content: { "application/json": { schema: { $ref: "#/components/schemas/FinishRecording" } } } },
          responses: {
            "202": { description: "Masuk antrean; pantau GET /api/v1/recordings/{id}" },
            "409": problemResponse("Belum ada audio, atau rekaman sudah diproses"),
            "413": problemResponse("Total audio terlalu besar"),
            ...common401,
            ...common403,
            ...common404,
          },
        },
      },
      "/api/v1/recordings/{id}/summary": {
        post: {
          summary: "Meminta penyusunan summary untuk rekaman berstatus Transkrip siap",
          security: [{ oauth2: ["recordings:write"] }],
          parameters: [idParam],
          responses: {
            "202": { description: "Masuk antrean; pantau GET /api/v1/recordings/{id}" },
            "409": problemResponse("Summary sudah diminta atau transkrip belum siap (conflict)"),
            "503": problemResponse("Pemrosesan belum bisa dimulai (service_unavailable)"),
            ...common401,
            ...common403,
            ...common404,
          },
        },
      },
      "/api/v1/recordings/{id}/intisari": {
        get: {
          summary: "Intisari rekaman: Inti, poin kunci, dan mind map",
          security: [{ oauth2: ["recordings:read"] }],
          parameters: [idParam, { name: "brain", in: "query", schema: { type: "string", format: "uuid" }, description: "Versi Team Brain (dari teamBrains)" }],
          responses: {
            "200": { description: "Intisari", content: { "application/json": { schema: { $ref: "#/components/schemas/Intisari" } } } },
            "409": problemResponse("Summary belum tersedia (summary_unavailable)"),
            ...common401,
            ...common403,
            ...common404,
          },
        },
      },
    },
  };
}
