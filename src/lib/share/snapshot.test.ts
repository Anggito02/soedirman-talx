import { describe, expect, it } from "vitest";
import { summarySchema } from "@/lib/pipeline/schemas";
import { anonymizer, buildShareSnapshot, shareSnapshotSchema } from "./snapshot";

const layers = summarySchema.parse({
  inti: "Pembicara 1 dan Pembicara 2 membahas jadwal.",
  poinKunci: [{ teks: "Budi Santoso meminta laporan [S0].", sumber: [0] }],
  topik: [{ judul: "Jadwal", isi: "Pak Budi Santoso setuju dengan Sri.", sumber: [0] }],
  peta: { konsep: [], hubungan: [] },
  tindakLanjut: [],
  khusus: {
    jenis: "interview",
    tema: [{ judul: "Air", ringkas: "", kutipan: [{ teks: "Kata Budi Santoso, airnya kurang.", sumber: [1] }] }],
    perbedaan: [],
  },
});

const base = {
  title: "Wawancara Budi Santoso",
  sessionType: "interview" as const,
  recordedAt: "2026-11-24T00:00:00.000Z",
  durationMs: 60_000,
  brainName: null,
  layers,
  segments: [
    { seq: 0, speaker: 0 },
    { seq: 1, speaker: 1 },
  ],
  speakers: [
    { speaker: 0, name: "Budi Santoso" },
    { speaker: 1, name: "Sri" },
  ],
};

describe("salinan link berbagi", () => {
  it("tanpa samaran: label pembicara diganti nama, kutipan diberi nama pembicaranya", () => {
    const snap = buildShareSnapshot({ ...base, anonymize: false });
    expect(snap.layers.inti).toBe("Budi Santoso dan Sri membahas jadwal.");
    expect(snap.quoteSpeakers).toEqual({ "1": "Sri" });
    expect(shareSnapshotSchema.parse(JSON.parse(JSON.stringify(snap)))).toEqual(snap);
  });

  it("disamarkan: nama di semua teks, termasuk judul dan kutipan, menjadi label", () => {
    const snap = buildShareSnapshot({ ...base, anonymize: true });
    const text = JSON.stringify(snap);
    expect(text).not.toMatch(/Budi|Sri\b/);
    expect(snap.title).toBe("Wawancara Pembicara 1");
    expect(snap.layers.inti).toBe("Pembicara 1 dan Pembicara 2 membahas jadwal.");
    expect(snap.layers.topik[0].isi).toBe("Pak Pembicara 1 setuju dengan Pembicara 2.");
    expect(snap.quoteSpeakers).toEqual({ "1": "Pembicara 2" });
    // Penanda jenis bagian khusus tidak ikut diubah.
    expect(snap.layers.khusus?.jenis).toBe("interview");
  });

  it("nama hanya diganti sebagai kata utuh, tanpa peduli huruf besar", () => {
    const hide = anonymizer([{ speaker: 0, name: "Sri" }]);
    expect(hide("sri setuju; Srikandi tidak.")).toBe("Pembicara 1 setuju; Srikandi tidak.");
  });
});
