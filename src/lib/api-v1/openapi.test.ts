import { describe, expect, it } from "vitest";
import { openApiDocument } from "./openapi";
import { createRecordingBody, IDEMPOTENCY_KEY } from "./schemas";

describe("OpenAPI v1", () => {
  const doc = openApiDocument("https://contoh.test");

  it("memuat semua rute v1 dan alamat OAuth", () => {
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths).sort()).toEqual([
      "/api/v1/recordings",
      "/api/v1/recordings/{id}",
      "/api/v1/recordings/{id}/chunks/{seq}",
      "/api/v1/recordings/{id}/finish",
      "/api/v1/recordings/{id}/intisari",
      "/api/v1/recordings/{id}/summary",
    ]);
    expect(doc.components.securitySchemes.oauth2.flows.authorizationCode.tokenUrl).toBe("https://contoh.test/api/oauth/token");
  });

  it("semua $ref menunjuk skema yang ada", () => {
    const refs = [...JSON.stringify(doc).matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(5);
    for (const ref of refs) expect(Object.keys(doc.components.schemas)).toContain(ref);
  });

  it("isian rekaman diturunkan dari skema Zod yang dipakai rute", () => {
    const schema = doc.components.schemas.CreateRecording as { properties: Record<string, unknown>; required?: string[] };
    expect(Object.keys(schema.properties).sort()).toEqual(["autoSummary", "languageHint", "layout", "recordedAt", "sessionType", "title"]);
    expect(schema.required).toEqual(["title"]);
    expect(createRecordingBody.safeParse({ title: "x", autoSummary: true }).success).toBe(true);
    expect(createRecordingBody.safeParse({ title: "x", rahasia: 1 }).success).toBe(false);
  });

  it("Idempotency-Key", () => {
    expect(IDEMPOTENCY_KEY.test("abc-123:x")).toBe(true);
    expect(IDEMPOTENCY_KEY.test("")).toBe(false);
    expect(IDEMPOTENCY_KEY.test("a b")).toBe(false);
  });
});
