import { describe, expect, it } from "vitest";
import type { MindMap } from "@/lib/recordings/mindmap";
import { mindMapDocSchema } from "./edit-doc";
import {
  addChild,
  addSibling,
  docToMindMap,
  findNode,
  flatten,
  indentNode,
  mindMapToDoc,
  moveInto,
  moveNode,
  outdentNode,
  removeNode,
  sourceHashOf,
  updateNode,
} from "./mindmap-doc";

const ai: MindMap = {
  center: "Rapat dusun",
  form: "rapat",
  branches: [
    {
      kind: "isu",
      text: "Kapan pendataan dimulai?",
      ms: 1000,
      children: [
        { kind: "usulan", text: "Bulan depan", ms: 2000, by: "Pembicara 1", children: [] },
        { kind: "keputusan", text: "Minggu kedua", ms: null, children: [] },
      ],
    },
    { kind: "tindak-lanjut", text: "Tindak lanjut", ms: null, children: [] },
  ],
};

const texts = (doc: ReturnType<typeof mindMapToDoc>) => flatten(doc).map(({ node, depth }) => `${"-".repeat(depth)}${node.text}`);

describe("mind map yang bisa disunting (bagian 35)", () => {
  it("mind map AI menjadi dokumen sah dan bisa dikembalikan tanpa kehilangan isi", () => {
    const doc = mindMapToDoc(ai);
    expect(mindMapDocSchema.safeParse(doc).success).toBe(true);
    expect(doc.branches[0].id).toBe("n0");
    expect(doc.branches[0].children[0]).toMatchObject({ id: "n0-0", origin: "ai", kind: "usulan", by: "Pembicara 1", ms: 2000 });
    expect(docToMindMap(doc)).toEqual(ai);
  });

  it("menambah, mengubah, menghapus, dan menggeser simpul", () => {
    let doc = mindMapToDoc(ai);
    const added = addChild(doc, "n0", "Usulan baru");
    doc = updateNode(added.doc, added.id, { color: 2, marks: ["penting"], note: "dari catatan" });
    expect(findNode(doc.branches, added.id)).toMatchObject({ text: "Usulan baru", origin: "user", color: 2 });
    doc = moveNode(doc, added.id, -1);
    expect(texts(doc)).toEqual(["Kapan pendataan dimulai?", "-Bulan depan", "-Usulan baru", "-Minggu kedua", "Tindak lanjut"]);
    const sibling = addSibling(doc, "n0", "Isu kedua");
    expect(texts(sibling.doc)[4]).toBe("Isu kedua");
    expect(texts(removeNode(sibling.doc, "n0"))).toEqual(["Isu kedua", "Tindak lanjut"]);
  });

  it("menjorokkan, menaikkan tingkat (ranting menjadi cabang), dan memindah ke cabang lain", () => {
    const doc = mindMapToDoc(ai);
    expect(texts(outdentNode(doc, "n0-1"))).toEqual(["Kapan pendataan dimulai?", "-Bulan depan", "Minggu kedua", "Tindak lanjut"]);
    expect(texts(indentNode(doc, "n0-1"))).toEqual(["Kapan pendataan dimulai?", "-Bulan depan", "--Minggu kedua", "Tindak lanjut"]);
    expect(texts(moveInto(doc, "n0-0", "n1"))).toEqual(["Kapan pendataan dimulai?", "-Minggu kedua", "Tindak lanjut", "-Bulan depan"]);
    // Tidak boleh dipindah ke dalam dirinya sendiri atau keturunannya.
    expect(moveInto(doc, "n0", "n0-0")).toBe(doc);
    expect(indentNode(doc, "n0")).toBe(doc);
    expect(outdentNode(doc, "n0")).toBe(doc);
  });

  it("sidik bahan AI berubah bila mind map AI berubah", async () => {
    const a = await sourceHashOf(mindMapToDoc(ai));
    expect(a).toBe(await sourceHashOf(mindMapToDoc(ai)));
    expect(a).not.toBe(await sourceHashOf(mindMapToDoc({ ...ai, center: "Rapat lain" })));
  });
});

describe("pembaruan berbagi struktur (perbaikan release-gate bagian 35)", () => {
  it("mengubah teks satu simpul tidak membuat objek baru untuk simpul lain", () => {
    const doc = mindMapToDoc(ai);
    const next = updateNode(doc, "n0-1", { text: "Minggu ketiga" });
    expect(next.branches[1]).toBe(doc.branches[1]);
    expect(next.branches[0].children[0]).toBe(doc.branches[0].children[0]);
    expect(next.branches[0]).not.toBe(doc.branches[0]);
    expect(next.branches[0].children[1].text).toBe("Minggu ketiga");
    // Simpul yang tidak ada: dokumen tidak berubah.
    expect(updateNode(doc, "tidak-ada", { text: "x" }).branches).toBe(doc.branches);
  });
});
