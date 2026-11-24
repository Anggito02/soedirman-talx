import { neon, Pool } from "@neondatabase/serverless";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser } from "@/lib/db/client";
import { brains, profiles, workspaceMembers, workspaces } from "@/lib/db/schema";

/**
 * Tes hak akses terhadap database sungguhan (docs/PLAN.md bagian 6).
 * Jalankan dengan `npm run test:db`. Dilewati bila DATABASE_URL tidak ada.
 * Tes berjalan berurutan dan saling melanjutkan keadaan.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `rls-${Date.now()}`;
const alice = `${run}-alice`;
const budi = `${run}-budi`;

/** Menggabungkan pesan galat beserta penyebabnya, karena Drizzle membungkus galat Postgres. */
function fullMessage(error: unknown): string {
  const parts: string[] = [];
  for (let e = error; e instanceof Error; e = e.cause) parts.push(e.message);
  return parts.join(" | ");
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error, "seharusnya ditolak database").not.toBeNull();
  expect(fullMessage(error)).toMatch(pattern);
}

const RLS = /row-level security/;

describe.skipIf(!url)("Row Level Security", () => {
  let workspaceId = "";

  beforeAll(async () => {
    for (const id of [alice, budi]) {
      await withUser(url, id, (tx) => tx.insert(profiles).values({ id, name: id }));
    }
    await withUser(url, alice, (tx) =>
      tx.insert(brains).values([
        { type: "main", ownerId: alice, name: "Main Brain Alice" },
        { type: "private", ownerId: alice, name: "Riset Desa" },
      ]),
    );
  });

  afterAll(async () => {
    // Dibersihkan sebagai pemilik database; workspace dan brain ikut terhapus lewat cascade.
    const sql = neon(url);
    await sql`delete from profiles where id in (${alice}, ${budi})`;
  });

  describe("semua tabel", () => {
    it("setiap tabel di schema public mengaktifkan Row Level Security", async () => {
      const sql = neon(url);
      const open = await sql`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`;
      expect(open.map((r) => r.tablename)).toEqual([]);
    });

    it("tanpa identitas pengguna, tidak ada baris yang terlihat", async () => {
      const pool = new Pool({ connectionString: url });
      try {
        const client = await pool.connect();
        try {
          await client.query("begin");
          await client.query("set local role app_user");
          const result = await client.query(
            "select (select count(*) from brains) + (select count(*) from profiles) + (select count(*) from workspaces) + (select count(*) from workspace_members) as total",
          );
          await client.query("rollback");
          expect(Number(result.rows[0].total)).toBe(0);
        } finally {
          client.release();
        }
      } finally {
        await pool.end();
      }
    });
  });

  describe("pengamanan lapisan database", () => {
    it("peran aplikasi tidak bisa membuat tabel sementara", async () => {
      await expectRejected(
        withUser(url, alice, (tx) =>
          tx.execute(sql`create temp table workspace_members (workspace_id uuid, user_id text, role text)`),
        ),
        /permission denied/,
      );
    });

    it("fungsi pemeriksa keanggotaan memakai tabel public, bukan nama yang bisa ditimpa", async () => {
      const sqlOwner = neon(url);
      const rows = await sqlOwner`
        select p.proname, p.proconfig, p.prosrc
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef`;
      expect(rows.length).toBeGreaterThanOrEqual(4);
      for (const row of rows) {
        expect(row.proconfig, String(row.proname)).toContain("search_path=pg_catalog, pg_temp");
        expect(String(row.prosrc), String(row.proname)).not.toMatch(/from\s+workspace_members\b/i);
      }
    });
  });

  describe("brain dan profil", () => {
    it("pemilik melihat brain miliknya", async () => {
      const rows = await withUser(url, alice, (tx) => tx.select().from(brains));
      expect(rows).toHaveLength(2);
    });

    it("pengguna lain tidak melihat brain orang lain", async () => {
      const rows = await withUser(url, budi, (tx) => tx.select().from(brains));
      expect(rows).toHaveLength(0);
    });

    it("pengguna lain tidak melihat profil orang lain", async () => {
      const rows = await withUser(url, budi, (tx) => tx.select().from(profiles));
      expect(rows.map((r) => r.id)).toEqual([budi]);
    });

    it("bahasa antarmuka di profil: hanya milik sendiri yang bisa diubah, dan hanya id atau en (PLAN bagian 22)", async () => {
      const setLocale = (userId: string, target: string, locale: string) =>
        withUser(url, userId, (tx) => tx.update(profiles).set({ locale }).where(eq(profiles.id, target)).returning({ id: profiles.id }));
      expect(await setLocale(alice, alice, "en")).toHaveLength(1);
      // Profil orang lain tidak terlihat untuk diubah: 0 baris, bukan galat.
      expect(await setLocale(budi, alice, "id")).toHaveLength(0);
      await expectRejected(setLocale(alice, alice, "fr"), /profiles_locale_valid/);
      const [row] = await withUser(url, alice, (tx) => tx.select({ locale: profiles.locale }).from(profiles).where(eq(profiles.id, alice)));
      expect(row.locale).toBe("en");
    });

    it("pengguna tidak bisa membuat brain atas nama orang lain", async () => {
      await expectRejected(
        withUser(url, budi, (tx) => tx.insert(brains).values({ type: "private", ownerId: alice, name: "Susupan" })),
        RLS,
      );
    });

    it("pengguna lain tidak bisa mengubah atau menghapus brain dan profil orang lain", async () => {
      await withUser(url, budi, async (tx) => {
        await tx.update(brains).set({ name: "Diretas" }).where(eq(brains.ownerId, alice));
        await tx.delete(brains).where(eq(brains.ownerId, alice));
        await tx.update(profiles).set({ name: "Diretas" }).where(eq(profiles.id, alice));
        await tx.delete(profiles).where(eq(profiles.id, alice));
      });
      const result = await withUser(url, alice, async (tx) => ({
        brains: await tx.select().from(brains),
        profile: await tx.select().from(profiles),
      }));
      expect(result.brains.map((r) => r.name).sort()).toEqual(["Main Brain Alice", "Riset Desa"]);
      expect(result.profile.map((r) => r.name)).toEqual([alice]);
    });

    it("pengguna tidak bisa menghapus profilnya sendiri", async () => {
      await withUser(url, budi, (tx) => tx.delete(profiles).where(eq(profiles.id, budi)));
      const rows = await withUser(url, budi, (tx) => tx.select().from(profiles));
      expect(rows.map((r) => r.id)).toEqual([budi]);
    });

    it("satu pengguna hanya boleh punya satu Main Brain", async () => {
      await expectRejected(
        withUser(url, alice, (tx) => tx.insert(brains).values({ type: "main", ownerId: alice, name: "Main kedua" })),
        /brains_one_main_per_owner|duplicate key/,
      );
    });

    it("updated_at berubah saat baris diubah", async () => {
      const [row] = await withUser(url, alice, (tx) =>
        tx.update(brains).set({ topic: "desa" }).where(eq(brains.name, "Riset Desa")).returning(),
      );
      expect(row.updatedAt.getTime()).toBeGreaterThan(row.createdAt.getTime());
    });
  });

  describe("workspace", () => {
    it("pengguna tidak bisa membuat workspace atas nama orang lain", async () => {
      await expectRejected(
        withUser(url, budi, (tx) => tx.insert(workspaces).values({ name: "Palsu", createdBy: alice })),
        RLS,
      );
    });

    it("pembuat workspace bisa membuatnya dan menjadi admin pertama", async () => {
      workspaceId = await withUser(url, alice, async (tx) => {
        const [ws] = await tx.insert(workspaces).values({ name: "Tim P3MD", createdBy: alice }).returning();
        await tx.insert(workspaceMembers).values({ workspaceId: ws.id, userId: alice, role: "admin" });
        return ws.id;
      });
      const rows = await withUser(url, alice, (tx) => tx.select().from(workspaces));
      expect(rows.map((r) => r.id)).toEqual([workspaceId]);
    });

    it("bukan anggota tidak melihat workspace maupun anggotanya", async () => {
      const result = await withUser(url, budi, async (tx) => ({
        workspaces: await tx.select().from(workspaces),
        members: await tx.select().from(workspaceMembers),
      }));
      expect(result).toEqual({ workspaces: [], members: [] });
    });

    it("bukan anggota tidak bisa mendaftarkan dirinya sendiri", async () => {
      for (const role of ["member", "admin"] as const) {
        await expectRejected(
          withUser(url, budi, (tx) => tx.insert(workspaceMembers).values({ workspaceId, userId: budi, role })),
          RLS,
        );
      }
    });

    it("bukan anggota tidak bisa menempelkan brain ke workspace orang lain", async () => {
      await expectRejected(
        withUser(url, budi, (tx) =>
          tx.insert(brains).values({ type: "collective", ownerId: budi, workspaceId, name: "Susupan" }),
        ),
        RLS,
      );
    });

    it("Main dan Private Brain tidak boleh terikat workspace", async () => {
      await expectRejected(
        withUser(url, alice, (tx) =>
          tx.insert(brains).values({ type: "private", ownerId: alice, workspaceId, name: "Salah jenis" }),
        ),
        /brains_collective_has_workspace/,
      );
    });

    it("admin menambah anggota, lalu anggota melihat workspace dan rekan-rekannya", async () => {
      await withUser(url, alice, (tx) => tx.insert(workspaceMembers).values({ workspaceId, userId: budi }));
      const result = await withUser(url, budi, async (tx) => ({
        workspaces: await tx.select().from(workspaces),
        members: await tx.select().from(workspaceMembers),
      }));
      expect(result.workspaces.map((r) => r.id)).toEqual([workspaceId]);
      expect(result.members.map((r) => r.userId).sort()).toEqual([alice, budi]);
    });

    it("anggota biasa tidak bisa mengubah workspace atau menaikkan perannya", async () => {
      await withUser(url, budi, async (tx) => {
        await tx.update(workspaces).set({ name: "Diambil alih" }).where(eq(workspaces.id, workspaceId));
        await tx.update(workspaceMembers).set({ role: "admin" }).where(eq(workspaceMembers.userId, budi));
      });
      const result = await withUser(url, alice, async (tx) => ({
        workspaces: await tx.select().from(workspaces),
        members: await tx.select().from(workspaceMembers).where(eq(workspaceMembers.userId, budi)),
      }));
      expect(result.workspaces[0].name).toBe("Tim P3MD");
      expect(result.members[0].role).toBe("member");
    });

    it("admin terakhir tidak bisa keluar atau menurunkan perannya", async () => {
      await expectRejected(
        withUser(url, alice, (tx) => tx.delete(workspaceMembers).where(eq(workspaceMembers.userId, alice))),
        /workspace_last_admin/,
      );
      await expectRejected(
        withUser(url, alice, (tx) =>
          tx.update(workspaceMembers).set({ role: "member" }).where(eq(workspaceMembers.userId, alice)),
        ),
        /workspace_last_admin/,
      );
    });

    it("pembuat yang sudah keluar tidak bisa mendaftarkan ulang dirinya sebagai admin", async () => {
      // Budi dinaikkan jadi admin, lalu Alice (pembuat) keluar.
      await withUser(url, alice, (tx) =>
        tx.update(workspaceMembers).set({ role: "admin" }).where(eq(workspaceMembers.userId, budi)),
      );
      await withUser(url, alice, (tx) => tx.delete(workspaceMembers).where(eq(workspaceMembers.userId, alice)));
      await expectRejected(
        withUser(url, alice, (tx) => tx.insert(workspaceMembers).values({ workspaceId, userId: alice, role: "admin" })),
        RLS,
      );
      // Admin yang tersisa mengembalikan Alice sebagai anggota biasa untuk tes berikutnya.
      await withUser(url, budi, (tx) => tx.insert(workspaceMembers).values({ workspaceId, userId: alice }));
    });

    it("anggota bisa membuat collective brain di workspace-nya", async () => {
      const [row] = await withUser(url, budi, (tx) =>
        tx.insert(brains).values({ type: "collective", ownerId: budi, workspaceId, name: "Brain Tim" }).returning(),
      );
      expect(row.workspaceId).toBe(workspaceId);
    });

    it("dua admin yang turun bersamaan: salah satunya ditolak", async () => {
      // Saat ini Budi admin dan Alice anggota; Alice dinaikkan agar ada dua admin.
      await withUser(url, budi, (tx) =>
        tx.update(workspaceMembers).set({ role: "admin" }).where(eq(workspaceMembers.userId, alice)),
      );
      const demote = (who: string) =>
        withUser(url, who, (tx) =>
          tx.update(workspaceMembers).set({ role: "member" }).where(eq(workspaceMembers.userId, who)),
        );
      const results = await Promise.allSettled([demote(alice), demote(budi)]);
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
      expect(rejected).toHaveLength(1);
      expect(fullMessage(rejected[0].reason)).toMatch(/workspace_last_admin/);
      const admins = await withUser(url, alice, (tx) =>
        tx.select().from(workspaceMembers).where(eq(workspaceMembers.role, "admin")),
      );
      expect(admins).toHaveLength(1);
    });

    it("admin bisa menghapus workspace beserta anggota dan collective brain-nya", async () => {
      const admin = await withUser(url, alice, async (tx) => {
        const rows = await tx.select().from(workspaceMembers).where(eq(workspaceMembers.role, "admin"));
        return rows[0].userId;
      });
      await withUser(url, admin, (tx) => tx.delete(workspaces).where(eq(workspaces.id, workspaceId)));
      const sqlOwner = neon(url);
      const left = await sqlOwner`
        select (select count(*) from workspace_members where workspace_id = ${workspaceId}) as members,
               (select count(*) from brains where workspace_id = ${workspaceId}) as brains`;
      expect(left[0]).toEqual({ members: "0", brains: "0" });
    });
  });
});
