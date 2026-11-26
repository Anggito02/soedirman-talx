import { describe, expect, it } from "vitest";
import { summaryPrompt } from "./prompts";
import { baseSummaryContext, contextChanged, storedContextMode } from "./summary-context";

const job = {
  brainSummary: "PROFIL-PENGETAHUAN-RAHASIA",
  prefs: { detail: "ringkas" as const, fokus: "FOKUS-PRIBADI", dikuasai: "ISTILAH-DIKUASAI" },
};

const promptFor = (inMainBrain: boolean) => {
  const own = baseSummaryContext({ ...job, inMainBrain });
  const { system, prompt } = summaryPrompt({
    sessionType: "meeting",
    title: "Rapat",
    durationText: "10:00",
    context: own.context,
    parts: [],
    prefs: own.prefs,
  });
  return `${system}\n${prompt}`;
};

describe("konteks summary dasar (bagian 30)", () => {
  it("rekaman di Main Brain memakai profil pengetahuan dan preferensi pribadi", () => {
    const text = promptFor(true);
    expect(baseSummaryContext({ ...job, inMainBrain: true }).mode).toBe("pribadi");
    expect(text).toContain("PROFIL-PENGETAHUAN-RAHASIA");
    expect(text).toContain("FOKUS-PRIBADI");
  });

  it("rekaman di luar Main Brain disusun netral, tanpa konteks dan preferensi pribadi", () => {
    const text = promptFor(false);
    expect(baseSummaryContext({ ...job, inMainBrain: false }).mode).toBe("netral");
    expect(text).not.toContain("PROFIL-PENGETAHUAN-RAHASIA");
    expect(text).not.toContain("FOKUS-PRIBADI");
    expect(text).not.toContain("ISTILAH-DIKUASAI");
  });

  it("summary lama tanpa catatan konteks dianggap pribadi", () => {
    expect(storedContextMode(null)).toBe("pribadi");
    expect(storedContextMode({ promptVersion: "lama" })).toBe("pribadi");
    expect(storedContextMode({ konteks: "netral" })).toBe("netral");
  });

  it("menawarkan susun ulang hanya bila keanggotaan Main Brain tidak cocok dengan konteks summary", () => {
    expect(contextChanged(null, true)).toBe(false);
    expect(contextChanged(null, false)).toBe(true);
    expect(contextChanged({ konteks: "netral" }, false)).toBe(false);
    expect(contextChanged({ konteks: "netral" }, true)).toBe(true);
  });
});
