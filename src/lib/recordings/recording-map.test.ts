import { describe, expect, it } from "vitest";
import type { Extraction } from "@/lib/pipeline/schemas";
import { cloudNodeKey, initialOpenClouds, layoutRecordingMap } from "./cloud-layout";
import { pageRank, topKey } from "./concept-graph";
import { buildRecordingMap, mapMapText, mentions, OTHER_CLOUD, recordingMapSchema } from "./recording-map";

const extraction = (konsep: Array<[string, number[]]>, hubungan: Array<[string, string, string, number[]]>): Extraction => ({
  judul: "Bagian",
  poinKunci: [],
  konsep: konsep.map(([nama, sumber]) => ({ nama, definisi: `Arti ${nama}.`, sumber })),
  hubungan: hubungan.map(([dari, ke, label, sumber]) => ({ dari, ke, label, sumber })),
  kutipan: [],
  tindakLanjut: [],
});

const segments: Record<number, string> = {
  1: "Dana desa tahun ini dipakai untuk jalan dusun.",
  2: "Jalan dusun yang rusak dibiayai dana desa.",
  3: "Pak Budi mengusulkan posyandu baru.",
  4: "Musyawarah desa memutuskan prioritas pembangunan.",
  9: "Cuaca hari ini cerah.",
};
const segmentList = Object.entries(segments).map(([seq, text]) => ({ seq: Number(seq), text }));

const topics = [
  { judul: "Anggaran", isi: "…", sumber: [1, 2] },
  { judul: "Kesehatan", isi: "…", sumber: [3] },
];

describe("PageRank", () => {
  it("konsep yang tersambung ke banyak konsep mendapat nilai tertinggi", () => {
    const keys = ["a", "b", "c", "d"];
    const rank = pageRank(keys, [
      { from: "a", to: "b", weight: 1 },
      { from: "a", to: "c", weight: 1 },
      { from: "a", to: "d", weight: 1 },
    ]);
    expect(topKey(keys, rank)).toBe("a");
    const total = [...rank.values()].reduce((s, v) => s + v, 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it("deterministik, dan seri dimenangkan yang lebih dulu", () => {
    const keys = ["x", "y"];
    const edges = [{ from: "x", to: "y", weight: 1 }];
    expect(pageRank(keys, edges)).toEqual(pageRank(keys, edges));
    expect(topKey(keys, pageRank(keys, edges))).toBe("x");
    expect(topKey([], new Map())).toBeNull();
  });
});

describe("pemeriksaan sebutan konsep", () => {
  it("cocok dengan nama lengkap, kata utama, dan imbuhan akhir; mengabaikan huruf besar dan tanda baca", () => {
    expect(mentions("Jalan dusun yang rusak", "jalan dusun")).toBe(true);
    expect(mentions("Desa itu, prioritas pembangunannya jelas.", "Pembangunan desa")).toBe(true);
    expect(mentions("Kami membahas anggaran.", "Dana desa")).toBe(false);
    // Satu kata umum saja tidak cukup.
    expect(mentions("Musyawarah desa memutuskan.", "Dana desa")).toBe(false);
    expect(mentions("", "Dana desa")).toBe(false);
  });
});

describe("peta konsep rekaman dari ekstraksi", () => {
  const map = buildRecordingMap({
    extractions: [
      extraction(
        [["Dana desa", [1, 2]], ["Jalan dusun", [1]], ["Pembicara 1", [1]]],
        [["Jalan dusun", "Dana desa", "dibiayai", [2]], ["Dana desa", "Jalan dusun", "dipakai untuk", [1]]],
      ),
      extraction(
        [["dana desa", [4]], ["Posyandu", [3]], ["Musyawarah", [4]], ["Cuaca", [9]]],
        [
          ["Posyandu", "Dana desa", "dibiayai", [3]],
          ["Musyawarah", "Dana desa", "menetapkan", [4]],
          ["Jalan dusun", "Dana desa", "dibiayai", [1]],
        ],
      ),
    ],
    topics,
    peta: {
      konsep: [
        { nama: "Dana Desa", definisi: "" },
        { nama: "Prioritas pembangunan", definisi: "Urutan pekerjaan." },
        { nama: "Gotong royong", definisi: "Tidak pernah disebut." },
      ],
      hubungan: [
        { dari: "Musyawarah", ke: "Prioritas pembangunan", label: "memutuskan" },
        { dari: "Gotong royong", ke: "Dana desa", label: "menghemat" },
      ],
    },
    segments: segmentList,
    otherTitle: "Lain-lain",
    rename: (text) => text.replace("Pak Budi", "Pembicara 1"),
  });

  it("menyatukan konsep bernama sama, membuang label pembicara, dan memakai kunci netral", () => {
    expect(map.concepts.map((c) => c.nama)).toEqual(["Dana desa", "Jalan dusun", "Posyandu", "Musyawarah", "Cuaca", "Prioritas pembangunan", "Gotong royong"]);
    expect(map.concepts.every((c) => /^k\d+$/.test(c.key))).toBe(true);
    const dana = map.concepts.find((c) => c.nama === "Dana desa")!;
    expect(dana.sumber).toEqual([1, 2, 4]);
    expect(recordingMapSchema.safeParse(map).success).toBe(true);
  });

  it("konsep pusat dipilih dengan PageRank", () => {
    expect(map.concepts.find((c) => c.key === map.center)?.nama).toBe("Dana desa");
  });

  it("awan menurut irisan sumber terbanyak; tanpa irisan ke topik terdekat; tak ditemukan di transkrip ke Lain-lain", () => {
    const cloud = (nama: string) => map.concepts.find((c) => c.nama === nama)!.cloud;
    expect(cloud("Dana desa")).toBe("t0");
    expect(cloud("Posyandu")).toBe("t1");
    // Segmen 4 lebih dekat ke topik Kesehatan (segmen 3) daripada Anggaran (segmen 1–2).
    expect(cloud("Musyawarah")).toBe("t1");
    expect(cloud("Gotong royong")).toBe(OTHER_CLOUD);
    expect(map.clouds.map((c) => c.id)).toEqual(["t0", "t1", OTHER_CLOUD]);
  });

  it("peta ringkas digabung: sumber konsep dan hubungan dicari di transkrip", () => {
    const byName = (nama: string) => map.concepts.find((c) => c.nama === nama)!;
    expect(byName("Prioritas pembangunan").sumber).toEqual([4]);
    expect(byName("Gotong royong").sumber).toEqual([]);
    // "Dana Desa" dari peta ringkas menyatu dengan "Dana desa" dari ekstraksi dan memakai sumbernya.
    expect(byName("Dana desa").sumber).toEqual([1, 2, 4]);
    const nameOf = new Map(map.concepts.map((c) => [c.key, c.nama]));
    const rel = (label: string) => map.relations.find((r) => r.label === label)!;
    expect(rel("memutuskan")).toMatchObject({ sumber: [4], weak: false });
    expect(nameOf.get(rel("memutuskan").from)).toBe("Musyawarah");
    expect(rel("menghemat")).toMatchObject({ sumber: [], weak: true, weight: 1 });
  });

  it("hubungan sama digabung dengan bobot jumlah segmen; hubungan yang tidak disebut di sumbernya ditandai lemah", () => {
    const nameOf = new Map(map.concepts.map((c) => [c.key, c.nama]));
    const find = (from: string, label: string) => map.relations.find((r) => nameOf.get(r.from) === from && r.label === label)!;
    expect(find("Jalan dusun", "dibiayai")).toMatchObject({ weight: 2, sumber: [1, 2], weak: false });
    // Segmen 3 menyebut posyandu, tapi tidak menyebut dana desa.
    expect(find("Posyandu", "dibiayai").weak).toBe(true);
    expect(find("Musyawarah", "menetapkan").weak).toBe(true);
  });

  it("awan pusat terbuka lebih dulu; awan tertutup menjadi satu simpul dan hubungannya digabung", () => {
    const open = initialOpenClouds(map);
    expect([...open]).toEqual(["t0"]);
    const layout = layoutRecordingMap(map, open);
    expect(layout.nodes.filter((n) => n.kind === "concept").map((n) => n.nama).sort()).toEqual(["Dana desa", "Jalan dusun"]);
    expect(layout.nodes.some((n) => n.key === cloudNodeKey("t1"))).toBe(true);
    const toOther = layout.edges.filter((e) => e.from === cloudNodeKey(OTHER_CLOUD) || e.to === cloudNodeKey(OTHER_CLOUD));
    expect(toOther).toHaveLength(1);
    expect(toOther[0]).toMatchObject({ label: "", cross: true });
    expect(layout.nodes.find((n) => n.nama === "Dana desa")?.center).toBe(true);
  });

  it("awan tidak saling tumpuk, juga saat semua dibuka", () => {
    const layout = layoutRecordingMap(map, new Set(map.clouds.map((c) => c.id)));
    expect(layout.nodes.filter((n) => n.kind === "concept")).toHaveLength(map.concepts.length);
    for (let i = 0; i < layout.clouds.length; i++) {
      for (let j = i + 1; j < layout.clouds.length; j++) {
        const a = layout.clouds[i];
        const b = layout.clouds[j];
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart).toBe(true);
      }
    }
    // Setiap konsep berada di dalam kotak awannya.
    for (const n of layout.nodes) {
      const box = layout.clouds.find((c) => c.id === n.cloud)!;
      expect(n.x).toBeGreaterThan(box.x);
      expect(n.x).toBeLessThan(box.x + box.w);
      expect(n.y).toBeGreaterThan(box.y);
      expect(n.y).toBeLessThan(box.y + box.h);
    }
  });

  it("penyamaran mengubah teks yang tampil tanpa mengubah kunci", () => {
    const hidden = mapMapText(map, (text) => text.replace(/Dana desa/gi, "X"));
    expect(hidden.concepts[0]).toMatchObject({ nama: "X", key: map.concepts[0].key });
    expect(hidden.relations.map((r) => [r.from, r.to])).toEqual(map.relations.map((r) => [r.from, r.to]));
  });

  it("rekaman tanpa ekstraksi menghasilkan peta kosong", () => {
    const empty = buildRecordingMap({ extractions: [], topics, segments: segmentList, otherTitle: "Lain-lain" });
    expect(empty).toEqual({ clouds: [], concepts: [], relations: [], center: null });
    expect(layoutRecordingMap(empty, new Set()).nodes).toEqual([]);
  });
});
