import { describe, expect, it } from "vitest";
import { edgePoint, layoutConcepts, type Hubungan, type Konsep } from "./concept-layout";

const k = (nama: string): Konsep => ({ nama, definisi: `${nama}.` });

describe("tata letak peta konsep", () => {
  const konsep = [k("Strategi perang"), k("Efisiensi"), k("Aplikasi korporat"), k("Kemenangan"), k("Garam")];
  const hubungan: Hubungan[] = [
    { dari: "Strategi perang", ke: "Efisiensi", label: "menuju" },
    { dari: "Strategi perang", ke: "Aplikasi korporat", label: "diterapkan" },
    { dari: "Strategi perang", ke: "Kemenangan", label: "untuk mencapai" },
  ];

  it("menaruh konsep paling terhubung di tengah dan yang lain melingkar di sekitarnya", () => {
    const { groups } = layoutConcepts(konsep, hubungan);
    expect(groups).toHaveLength(1);
    const root = groups[0].nodes.find((n) => n.level === 0);
    expect(root?.nama).toBe("Strategi perang");
    expect([root?.x, root?.y]).toEqual([0, 0]);
    const around = groups[0].nodes.filter((n) => n.level === 1);
    expect(around).toHaveLength(3);
    // Tiga simpul tidak boleh bertumpuk di satu titik.
    expect(new Set(around.map((n) => `${Math.round(n.x)},${Math.round(n.y)}`)).size).toBe(3);
  });

  it("memisahkan konsep tanpa hubungan dan mengabaikan hubungan ke konsep yang tidak ada", () => {
    const { groups, loose } = layoutConcepts(konsep, [...hubungan, { dari: "Garam", ke: "Tidak ada", label: "x" }]);
    expect(loose.map((c) => c.nama)).toEqual(["Garam"]);
    expect(groups[0].edges).toHaveLength(3);
  });

  it("membagi peta yang terputus menjadi beberapa kelompok", () => {
    const { groups } = layoutConcepts(
      [k("A"), k("B"), k("C"), k("D")],
      [
        { dari: "A", ke: "B", label: "x" },
        { dari: "C", ke: "D", label: "y" },
      ],
    );
    expect(groups).toHaveLength(2);
  });

  it("menandai hubungan silang dan membuang hubungan ganda", () => {
    const { groups } = layoutConcepts(
      [k("A"), k("B"), k("C")],
      [
        { dari: "A", ke: "B", label: "x" },
        { dari: "A", ke: "C", label: "y" },
        { dari: "B", ke: "C", label: "z" },
        { dari: "a", ke: "b", label: "X" },
      ],
    );
    expect(groups[0].edges.map((e) => e.cross)).toEqual([false, false, true]);
  });

  it("tidak menumpuk simpul pada bentuk peta yang umum", () => {
    const names = Array.from({ length: 10 }, (_, i) => `Konsep nomor ${i}`);
    const shapes: Array<[number, number][]> = [
      [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 7], [0, 8], [0, 9]],
      [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [2, 6], [2, 7], [3, 8], [3, 9]],
      [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9]],
    ];
    for (const shape of shapes) {
      const { groups } = layoutConcepts(
        names.map(k),
        shape.map(([a, b]) => ({ dari: names[a], ke: names[b], label: "terkait" })),
      );
      const nodes = groups.flatMap((g) => g.nodes);
      for (const [i, a] of nodes.entries()) {
        for (const b of nodes.slice(i + 1)) {
          const apartX = Math.abs(a.x - b.x) >= (a.w + b.w) / 2;
          const apartY = Math.abs(a.y - b.y) >= 34;
          expect(apartX || apartY, `${a.nama} dan ${b.nama} bertumpuk`).toBe(true);
        }
      }
    }
  });

  it("memotong garis di tepi simpul tujuan", () => {
    const a = { key: "a", nama: "A", shown: "A", x: 0, y: 0, w: 100, level: 0 };
    const b = { key: "b", nama: "B", shown: "B", x: 200, y: 0, w: 100, level: 1 };
    expect(edgePoint(a, b)).toEqual({ x: 147, y: 0 });
  });
});
