/**
 * Header keamanan untuk semua balasan Worker (docs/PLAN.md bagian 39). Header yang sudah disetel rute (mis.
 * `Referrer-Policy` di halaman link berbagi) tidak ditimpa.
 */

/** Ditegakkan: tidak bergantung pada skrip atau gaya sisipan, jadi tidak bisa merusak halaman. */
const ENFORCED_CSP = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";

/** Kebijakan lengkap, masih mode lapor. vinext menyisipkan skrip data halaman, jadi skrip sisipan masih diizinkan. */
const REPORTED_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

const SECURITY_HEADERS: Record<string, string> = {
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "microphone=(self), camera=(), geolocation=(), payment=(), usb=()",
  "content-security-policy": ENFORCED_CSP,
  "content-security-policy-report-only": REPORTED_CSP,
};

export function withSecurityHeaders(response: Response): Response {
  // Balasan peningkatan protokol (101) tidak boleh dibungkus ulang.
  if (response.status === 101) return response;
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!secured.headers.has(name)) secured.headers.set(name, value);
  }
  return secured;
}
