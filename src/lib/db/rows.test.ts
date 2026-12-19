import { describe, expect, it } from "vitest";
import { z } from "zod";
import { firstRow } from "./rows";

const schema = z.object({ status: z.string() });

describe("firstRow", () => {
  it("null hanya bila tidak ada baris", () => {
    expect(firstRow(schema, [])).toBeNull();
    expect(firstRow(schema, [{ status: "done" }, { status: "failed" }])).toEqual({ status: "done" });
  });

  it("baris yang bentuknya salah melempar galat", () => {
    expect(() => firstRow(schema, [{ status: 1 }])).toThrow();
  });
});
