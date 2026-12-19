import { describe, expect, it } from "vitest";
import { withSecurityHeaders } from "./headers";

describe("header keamanan", () => {
  it("menambah header tanpa mengubah isi, status, dan cookie", async () => {
    const original = new Response("isi", {
      status: 201,
      headers: [
        ["set-cookie", "a=1"],
        ["set-cookie", "b=2"],
      ],
    });
    const secured = withSecurityHeaders(original);
    expect(secured.status).toBe(201);
    expect(await secured.text()).toBe("isi");
    expect(secured.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
    expect(secured.headers.get("x-frame-options")).toBe("DENY");
    expect(secured.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(secured.headers.get("permissions-policy")).toContain("microphone=(self)");
  });

  it("tidak menimpa header yang sudah disetel rute", () => {
    const secured = withSecurityHeaders(new Response(null, { status: 204, headers: { "referrer-policy": "no-referrer" } }));
    expect(secured.headers.get("referrer-policy")).toBe("no-referrer");
    expect(secured.status).toBe(204);
  });
});
