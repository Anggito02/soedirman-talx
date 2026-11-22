import { describe, expect, it } from "vitest";
import { isReadonlyCookieError } from "./errors";

describe("galat cookie read-only", () => {
  it("dikenali dari pesan vinext/Next walau nama kelasnya berubah", () => {
    class X extends Error {}
    expect(
      isReadonlyCookieError(new X("Cookies can only be modified in a Server Action or Route Handler. Read more: https://nextjs.org")),
    ).toBe(true);
    class ReadonlyRequestCookiesError extends Error {}
    expect(isReadonlyCookieError(new ReadonlyRequestCookiesError("lain"))).toBe(true);
  });

  it("galat lain tidak dianggap galat cookie", () => {
    expect(isReadonlyCookieError(new Error("fetch failed"))).toBe(false);
    expect(isReadonlyCookieError("Cookies can only be modified")).toBe(false);
  });
});
