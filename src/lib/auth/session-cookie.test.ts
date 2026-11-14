import { describe, expect, it } from "vitest";
import { hasSessionCookie, SESSION_COOKIE_PREFIX } from "./session-cookie";

describe("hasSessionCookie", () => {
  it("mengenali cookie token sesi dan cache sesi Neon Auth", () => {
    expect(hasSessionCookie(["__Secure-neon-auth.session_token"])).toBe(true);
    expect(hasSessionCookie(["lain", "__Secure-neon-auth.local.session_data"])).toBe(true);
  });

  it("mengabaikan cookie lain, termasuk cookie Neon Auth yang bukan sesi", () => {
    expect(hasSessionCookie([])).toBe(false);
    expect(hasSessionCookie(["__Secure-neon-auth.session_challenge", "theme"])).toBe(false);
  });

  it("awalan sama dengan konstanta di paket @neondatabase/auth", async () => {
    // Paket tidak mengekspor konstantanya, jadi dicocokkan dengan teks di berkas distribusinya.
    const { readFileSync, readdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const dir = join(process.cwd(), "node_modules/@neondatabase/auth/dist");
    const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".mjs"));
    const source = files.map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    expect(source).toContain(`"${SESSION_COOKIE_PREFIX.slice(0, -1)}"`);
    expect(source).toContain("session_token");
    expect(source).toContain("local.session_data");
  });
});
