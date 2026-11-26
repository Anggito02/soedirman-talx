import { describe, expect, it } from "vitest";
import { layoutRecordingMap } from "@/lib/recordings/cloud-layout";
import type { RecordingMap } from "@/lib/recordings/recording-map";
import { conceptDocSchema } from "./edit-doc";
import {
  addCloud,
  addConcept,
  addRelation,
  clearPositions,
  conceptDocToPeta,
  docToRecordingMap,
  moveConcept,
  recordingMapToDoc,
  removeCloud,
  removeConcept,
  reverseRelation,
  updateConcept,
} from "./concept-doc";

const ai: RecordingMap = {
  clouds: [
    { id: "t0", judul: "Dana", sumber: [1] },
    { id: "lain", judul: "Lain-lain", sumber: [] },
  ],
  concepts: [
    { key: "k0", nama: "Dana desa", definisi: "Anggaran desa.", cloud: "t0", sumber: [1, 2], rank: 0.6 },
    { key: "k1", nama: "Jalan", definisi: "", cloud: "t0", sumber: [3], rank: 0.3 },
    { key: "k2", nama: "Musyawarah", definisi: "", cloud: "lain", sumber: [], rank: 0.1 },
  ],
  relations: [{ from: "k0", to: "k1", label: "membiayai", sumber: [2], weight: 2, weak: false }],
  center: "k0",
};

describe("peta konsep yang bisa disunting (bagian 35)", () => {
  it("peta AI menjadi dokumen sah dan kembali tanpa kehilangan sumber, rank, dan bobot", () => {
    const doc = recordingMapToDoc(ai);
    expect(conceptDocSchema.safeParse(doc).success).toBe(true);
    expect(docToRecordingMap(doc, ai)).toEqual(ai);
  });

  it("konsep dan hubungan buatan sendiri tanpa sumber, dengan garis biasa", () => {
    let doc = recordingMapToDoc(ai);
    const added = addConcept(doc, "t0", "Gotong royong");
    doc = addRelation(added.doc, added.key, "k0", "mendukung");
    const map = docToRecordingMap(doc, ai);
    expect(map.concepts.find((c) => c.key === added.key)).toMatchObject({ sumber: [], rank: 0 });
    expect(map.relations.at(-1)).toMatchObject({ from: added.key, to: "k0", weight: 1, weak: false });
    expect(conceptDocSchema.safeParse(doc).success).toBe(true);
  });

  it("membalik arah, memindah awan, membuat awan sendiri, dan menghapus konsep beserta hubungannya", () => {
    let doc = reverseRelation(recordingMapToDoc(ai), 0);
    expect(doc.relations[0]).toMatchObject({ from: "k1", to: "k0" });
    const cloud = addCloud(doc, "Pembangunan");
    doc = moveConcept(cloud.doc, "k1", cloud.id);
    expect(doc.concepts.find((c) => c.key === "k1")?.cloud).toBe(cloud.id);
    // Awan berisi konsep tidak bisa dihapus; awan kosong bisa.
    expect(removeCloud(doc, cloud.id)).toBe(doc);
    doc = removeConcept(doc, "k1");
    expect(doc.relations).toEqual([]);
    expect(removeCloud(doc, cloud.id).clouds.map((c) => c.id)).toEqual(["t0", "lain"]);
  });

  it("posisi hasil digeser dipakai tata letak, dan bisa dikembalikan ke otomatis", () => {
    const doc = updateConcept(recordingMapToDoc(ai), "k1", { x: 400, y: 300 });
    const open = new Set(["t0", "lain"]);
    const layout = layoutRecordingMap(docToRecordingMap(doc, ai), open);
    const box = layout.clouds.find((c) => c.id === "t0")!;
    const node = layout.nodes.find((n) => n.key === "k1")!;
    expect(node.x - box.x).toBe(400);
    expect(node.y - box.y).toBe(300);
    // Awan melebar supaya simpul yang digeser tetap di dalamnya.
    expect(box.w).toBeGreaterThan(400);
    expect(box.h).toBeGreaterThan(300);
    expect(clearPositions(doc).concepts.some((c) => c.x !== undefined)).toBe(false);
    // Memindah awan membuang posisi lama.
    expect(moveConcept(doc, "k1", "lain").concepts.find((c) => c.key === "k1")?.x).toBeUndefined();
  });
});

describe("bahan peta brain dari suntingan (bagian 35, potongan 5)", () => {
  it("hubungan memakai nama konsep, dan konsep yang dihapus tidak meninggalkan hubungan", () => {
    const doc = recordingMapToDoc(ai);
    expect(conceptDocToPeta(doc)).toEqual({
      konsep: [
        { nama: "Dana desa", definisi: "Anggaran desa." },
        { nama: "Jalan", definisi: "" },
        { nama: "Musyawarah", definisi: "" },
      ],
      hubungan: [{ dari: "Dana desa", ke: "Jalan", label: "membiayai" }],
    });
    expect(conceptDocToPeta(removeConcept(doc, "k1")).hubungan).toEqual([]);
  });
});
