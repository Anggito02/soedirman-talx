import { describe, expect, it } from "vitest";
import { betweenness, louvain } from "@/lib/recordings/concept-graph";
import { initialOpenClouds, layoutRecordingMap } from "@/lib/recordings/cloud-layout";
import { OTHER_CLOUD, recordingMapSchema } from "@/lib/recordings/recording-map";
import { buildBrainMap, type BrainConcept, type BrainRelation } from "./brain-map";

/** Dua kelompok rapat (a-b-c dan x-y-z) yang disambung satu jembatan c–x, ditambah satu konsep lepas. */
const ids = ["a", "b", "c", "x", "y", "z", "lepas"];
const edge = (from: string, to: string, weight = 1) => ({ from, to, weight });
const edges = [edge("a", "b"), edge("b", "c"), edge("a", "c"), edge("x", "y"), edge("y", "z"), edge("x", "z"), edge("c", "x")];

describe("Louvain", () => {
  it("memisahkan dua kelompok rapat; konsep tanpa hubungan menjadi kelompoknya sendiri", () => {
    const c = louvain(ids, edges);
    expect(c.get("a")).toBe(c.get("b"));
    expect(c.get("b")).toBe(c.get("c"));
    expect(c.get("x")).toBe(c.get("y"));
    expect(c.get("y")).toBe(c.get("z"));
    expect(c.get("a")).not.toBe(c.get("x"));
    expect(c.get("lepas")).not.toBe(c.get("a"));
    expect(c.get("lepas")).not.toBe(c.get("x"));
    expect(c.get("a")).toBe(0);
  });

  it("deterministik, dan aman untuk graf kosong", () => {
    expect(louvain(ids, edges)).toEqual(louvain(ids, edges));
    expect(louvain([], [])).toEqual(new Map());
    expect(louvain(["p", "q"], [])).toEqual(new Map([["p", 0], ["q", 1]]));
  });
});

describe("betweenness", () => {
  it("konsep jembatan bernilai tertinggi; ujung rantai bernilai nol", () => {
    const b = betweenness(ids, edges);
    expect(b.get("c")).toBeGreaterThan(b.get("a")!);
    expect(b.get("x")).toBeGreaterThan(b.get("z")!);
    expect(b.get("lepas")).toBe(0);
    // c berada di jalur terpendek antara {a, b} dan {x, y, z}: 2 × 3 = 6 pasangan.
    expect(b.get("c")).toBe(6);
  });
});

describe("peta konsep brain berawan", () => {
  const concepts: BrainConcept[] = ids.map((id) => ({ id, name: id.toUpperCase(), definition: `Arti ${id}.`, recordings: 1 }));
  const relations: BrainRelation[] = [
    ...edges.map((e) => ({ from: e.from, to: e.to, label: "terkait", support: 1 })),
    { from: "a", to: "b", label: "bagian dari", support: 3 },
    { from: "a", to: "hilang", label: "ke konsep yang tidak ada", support: 1 },
  ];
  const map = buildBrainMap({ concepts, relations, otherTitle: "Lain-lain" });

  it("awan per kelompok dinamai konsep terpentingnya; kelompok satu konsep masuk Lain-lain", () => {
    expect(recordingMapSchema.safeParse(map).success).toBe(true);
    const cloudOf = (nama: string) => map.concepts.find((c) => c.nama === nama)!.cloud;
    expect(cloudOf("A")).toBe(cloudOf("C"));
    expect(cloudOf("X")).toBe(cloudOf("Z"));
    expect(cloudOf("A")).not.toBe(cloudOf("X"));
    expect(cloudOf("LEPAS")).toBe(OTHER_CLOUD);
    expect(map.clouds.at(-1)?.id).toBe(OTHER_CLOUD);
    const first = map.clouds[0];
    expect(map.concepts.filter((c) => c.cloud === first.id).map((c) => c.nama)).toContain(first.judul);
  });

  it("konsep penghubung ditandai; bobot garis dari jumlah rekaman; hubungan ke konsep yang tidak ada dibuang", () => {
    expect(map.concepts.filter((c) => c.bridge).map((c) => c.nama).sort()).toEqual(["C", "X"]);
    const strong = map.relations.find((r) => r.label === "bagian dari");
    expect(strong?.weight).toBe(3);
    expect(map.relations.some((r) => r.label === "ke konsep yang tidak ada")).toBe(false);
    expect(map.relations.every((r) => !r.weak)).toBe(true);
  });

  it("digambar dengan tata letak berawan yang sama seperti peta rekaman", () => {
    const layout = layoutRecordingMap(map, initialOpenClouds(map));
    expect(layout.clouds.filter((c) => c.open)).toHaveLength(1);
    expect(layout.nodes.length).toBeGreaterThan(0);
  });

  it("brain tanpa konsep menghasilkan peta kosong", () => {
    expect(buildBrainMap({ concepts: [], relations: [], otherTitle: "Lain-lain" })).toEqual({ clouds: [], concepts: [], relations: [], center: null });
  });
});
