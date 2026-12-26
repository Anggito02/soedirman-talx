import { readAccount } from "@/lib/account/bootstrap";
import { json, problem, v1Route } from "@/lib/api-v1/http";
import { decodeCursor, listClientRecordings } from "@/lib/api-v1/recordings";
import { createRecordingBody, IDEMPOTENCY_KEY } from "@/lib/api-v1/schemas";
import { decideLayout } from "@/lib/recordings/layout";
import { AppQuotaExceeded, insertRecording, readOwnRecording } from "@/lib/recordings/store";

/**
 * Membuat rekaman dari aplikasi lain (docs/PLAN.md bagian 41.3). Audio menyusul lewat
 * `PUT /api/v1/recordings/{id}/chunks/{seq}`, lalu `POST …/finish`. Rekaman masuk Main Brain pengguna.
 */
export const POST = v1Route("recordings:write", async ({ request, grant, db }) => {
  const key = request.headers.get("idempotency-key");
  if (key !== null && !IDEMPOTENCY_KEY.test(key)) return problem(400, "invalid_request", "Idempotency-Key harus 1–100 huruf, angka, atau . _ : -");
  const parsed = createRecordingBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return problem(400, "invalid_request", "Isian rekaman tidak lengkap atau tidak sah.");
  const input = parsed.data;
  const account = await readAccount(db, grant.userId);
  if (!account) return problem(403, "invalid_token", "Akun pemilik token belum siap. Minta pengguna masuk ke Soedirman-Talx sekali.");
  const layout = decideLayout(input.layout, input.languageHint ?? null);
  try {
    const id = await insertRecording(db, grant.userId, {
      title: input.title,
      sessionType: input.sessionType,
      source: "recorded",
      languageHint: input.languageHint ?? null,
      originalFilename: null,
      recordedAt: input.recordedAt ? new Date(input.recordedAt) : null,
      layout,
      mainBrainId: account.mainBrain.id,
      inMainBrain: true,
      brainIds: [],
      autoSummary: input.autoSummary,
      client: { id: grant.clientId, requestId: key },
    });
    if (id === null) return problem(429, "quota_exceeded", "Batas harian pengguna ini sudah tercapai: 10 rekaman atau 5 jam audio per hari.");
    // Tata letak dan status dibaca dari baris yang tersimpan, supaya percobaan ulang idempoten mendapat rekaman aslinya.
    const stored = await readOwnRecording(db, grant.userId, id);
    return json({ id, layout: stored?.layout ?? layout, status: stored?.status ?? "uploading" }, 201, { location: `/api/v1/recordings/${id}` });
  } catch (error) {
    if (error instanceof AppQuotaExceeded) return problem(429, "app_quota_exceeded", "Batas rekaman harian aplikasi ini sudah tercapai.");
    throw error;
  }
});

/** Rekaman buatan aplikasi ini milik pemilik token, terbaru dulu. `?cursor=` dari jawaban sebelumnya, `?limit=` 1–50. */
export const GET = v1Route("recordings:read", async ({ request, grant, db }) => {
  const url = new URL(request.url);
  const limitText = url.searchParams.get("limit");
  const limit = limitText === null ? 20 : Number(limitText);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) return problem(400, "invalid_request", "limit harus 1–50.");
  const cursorText = url.searchParams.get("cursor");
  const cursor = cursorText ? decodeCursor(cursorText) : null;
  if (cursorText && !cursor) return problem(400, "invalid_request", "cursor tidak sah.");
  return json(await listClientRecordings(db, grant.userId, grant.clientId, cursor, limit));
});
