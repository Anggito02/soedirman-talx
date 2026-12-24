import { openApiDocument } from "@/lib/api-v1/openapi";

/** Spesifikasi OpenAPI 3.1 untuk API v1 (docs/PLAN.md bagian 41.3); publik, tanpa token. */
export function GET(request: Request): Response {
  const origin = new URL(request.url).origin;
  return Response.json(openApiDocument(origin), { headers: { "cache-control": "public, max-age=300" } });
}
