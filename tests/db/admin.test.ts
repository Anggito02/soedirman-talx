import { neon } from "@neondatabase/serverless";
import { sql as dsql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readAccount, ensureAccount } from "@/lib/account/bootstrap";
import {
  AdminError,
  createClient,
  grantAdmin,
  listAdmins,
  listClients,
  listUsers,
  readAdminRole,
  revokeAdmin,
  rotateClientSecret,
  setClientStatus,
  setUserDisabled,
} from "@/lib/admin/store";
import { sha256Hex } from "@/lib/admin/secret";
import { isDisabledAccountError, withUser } from "@/lib/db/client";

/** Peran admin, akun nonaktif, dan aplikasi API (docs/PLAN.md bagian 41) terhadap Neon sungguhan. */
const url = process.env.DATABASE_URL ?? "";
const run = `admin-${Date.now()}`;
const sari = { id: `${run}-sari`, name: `Sari ${run}` }; // superadmin
const umar = { id: `${run}-umar`, name: `Umar ${run}` }; // admin pengguna
const ayu = { id: `${run}-ayu`, name: `Ayu ${run}` }; // admin aplikasi
const budi = { id: `${run}-budi`, name: `Budi ${run}` }; // pengguna biasa
const tono = { id: `${run}-tono`, name: `Tono ${run}` }; // pengguna yang dinonaktifkan

const kind = (promise: Promise<unknown>) =>
  promise.then(
    () => "ok",
    (error: unknown) => (error instanceof AdminError ? error.kind : isDisabledAccountError(error) ? "disabled" : `galat: ${String(error)}`),
  );

const clientInput = {
  name: `Aplikasi ${run}`,
  description: "",
  redirectUris: ["https://contoh.test/callback"],
  scopes: ["recordings:write" as const, "recordings:read" as const],
  dailyRecordingLimit: 20,
};

describe.skipIf(!url)("halaman admin", () => {
  beforeAll(async () => {
    await Promise.all([sari, umar, ayu, budi, tono].map((u) => ensureAccount(url, u)));
    const sql = neon(url);
    await sql`insert into admin_roles (user_id, level, permissions) values
      (${sari.id}, 'superadmin', '{}'), (${umar.id}, 'admin', '{users}'), (${ayu.id}, 'admin', '{apps}')`;
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from api_clients where name = ${clientInput.name}`;
    await sql`delete from profiles where id like ${`${run}-%`}`;
  });

  it("peran terbaca oleh pemiliknya sendiri saja", async () => {
    expect(await readAdminRole(url, sari.id)).toEqual({ level: "superadmin", permissions: [] });
    expect(await readAdminRole(url, umar.id)).toEqual({ level: "admin", permissions: ["users"] });
    expect(await readAdminRole(url, budi.id)).toBeNull();
    const seen = await withUser(url, budi.id, (tx) => tx.execute(dsql`select user_id from admin_roles`));
    expect(seen.rows).toHaveLength(0);
  });

  it("pengguna biasa dan admin aplikasi tidak bisa menulis admin_roles langsung", async () => {
    for (const user of [budi, ayu]) {
      const attempt = withUser(url, user.id, (tx) =>
        tx.execute(dsql`insert into admin_roles (user_id, level, permissions) values (${user.id}, 'superadmin', '{}')`),
      );
      await expect(attempt).rejects.toThrow();
    }
  });

  it("daftar pengguna hanya untuk admin pengguna, tanpa isi rekaman", async () => {
    expect(await kind(listUsers(url, budi.id, "", 1))).toBe("forbidden");
    expect(await kind(listUsers(url, ayu.id, "", 1))).toBe("forbidden");
    const { users, total } = await listUsers(url, umar.id, tono.name, 1);
    expect(total).toBe(1);
    expect(users[0]).toMatchObject({ id: tono.id, name: tono.name, adminLevel: null, recordingsTotal: 0 });
    expect(Object.keys(users[0]).some((k) => /title|text|summary/i.test(k))).toBe(false);
  });

  it("akun nonaktif ditolak database di semua kueri, lalu bisa diaktifkan lagi", async () => {
    await setUserDisabled(url, umar.id, tono.id, true);
    expect(await kind(readAccount(url, tono.id))).toBe("disabled");
    expect(await kind(withUser(url, tono.id, (tx) => tx.execute(dsql`select 1`)))).toBe("disabled");
    await setUserDisabled(url, umar.id, tono.id, false);
    expect(await readAccount(url, tono.id)).not.toBeNull();
  });

  it("batas menonaktifkan: bukan diri sendiri, bukan superadmin, admin hanya oleh superadmin", async () => {
    expect(await kind(setUserDisabled(url, umar.id, umar.id, true))).toBe("conflict");
    expect(await kind(setUserDisabled(url, umar.id, sari.id, true))).toBe("forbidden");
    expect(await kind(setUserDisabled(url, umar.id, ayu.id, true))).toBe("forbidden");
    expect(await kind(setUserDisabled(url, budi.id, tono.id, true))).toBe("forbidden");
    await setUserDisabled(url, sari.id, ayu.id, true);
    await setUserDisabled(url, sari.id, ayu.id, false);
    expect(await readAccount(url, ayu.id)).not.toBeNull();
  });

  it("aplikasi API hanya untuk admin aplikasi; secret disimpan sebagai hash", async () => {
    expect(await kind(createClient(url, budi.id, clientInput))).toBe("forbidden");
    expect(await kind(createClient(url, umar.id, clientInput))).toBe("forbidden");
    const { client, secret } = await createClient(url, ayu.id, clientInput);
    expect(secret.startsWith(client.secretPrefix ?? "?")).toBe(true);
    const [row] = await neon(url)`select secret_hash from api_clients where id = ${client.id}`;
    expect(row.secret_hash).toBe(await sha256Hex(secret));
    expect(row.secret_hash).not.toContain(secret);

    expect(await listClients(url, budi.id)).toEqual([]);
    expect(await listClients(url, umar.id)).toEqual([]);
    expect((await listClients(url, sari.id)).some((c) => c.id === client.id)).toBe(true);

    expect(await kind(setClientStatus(url, budi.id, client.id, false))).toBe("not_found");
    expect((await setClientStatus(url, ayu.id, client.id, false)).status).toBe("disabled");
    const fresh = await rotateClientSecret(url, ayu.id, client.id);
    const [after] = await neon(url)`select secret_hash from api_clients where id = ${client.id}`;
    expect(after.secret_hash).toBe(await sha256Hex(fresh));
  });

  it("mengelola admin hanya untuk superadmin", async () => {
    expect(await kind(listAdmins(url, ayu.id))).toBe("forbidden");
    expect(await kind(grantAdmin(url, ayu.id, "siapa@contoh.test", ["apps"]))).toBe("forbidden");
    expect(await kind(grantAdmin(url, sari.id, `tidak-ada-${run}@contoh.test`, ["apps"]))).toBe("not_found");
    const admins = await listAdmins(url, sari.id);
    expect(admins.find((a) => a.userId === ayu.id)).toMatchObject({ level: "admin", permissions: ["apps"] });
    expect(await kind(revokeAdmin(url, sari.id, sari.id))).toBe("not_found");
    await revokeAdmin(url, sari.id, ayu.id);
    expect(await readAdminRole(url, ayu.id)).toBeNull();
  });
});
