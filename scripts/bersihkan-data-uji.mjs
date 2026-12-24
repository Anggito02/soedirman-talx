// Menghapus sisa data tes database yang tidak sempat dibersihkan (mis. karena koneksi ke Neon putus di tengah tes).
// Database lokal sama dengan produksi, jadi skrip ini sangat berhati-hati:
//   - hanya profil dengan id pola tes `<awalan>-<13 digit waktu>-<nama>` (lihat `const run` di tests/db/*.test.ts),
//     hanya yang TIDAK punya akun login Neon Auth dan BUKAN admin;
//   - hanya aplikasi API yang namanya berakhiran pola tes `<awalan>-<13 digit>` dan tidak dibuat akun mana pun;
//   - berhenti bila ada audio di R2 yang ikut terkait (tes tidak pernah mengunggah audio sungguhan);
//   - tanpa `--hapus` hanya menampilkan daftar.
//
// Pakai:
//   npm run test:db:bersihkan            → lihat daftar saja
//   npm run test:db:bersihkan -- --hapus → hapus
// atau: node --env-file=.env.local scripts/bersihkan-data-uji.mjs [--hapus]
import { neon } from "@neondatabase/serverless";

const TEST_PROFILE = "^[a-z0-9]+-[0-9]{13}-[a-z0-9]+$";
const TEST_CLIENT = " [a-z0-9]+-[0-9]{13}$";
const apply = process.argv.includes("--hapus");

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL belum diisi (jalankan dengan --env-file=.env.local).");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);

const profiles = await sql`
  select p.id, p.name,
         (select count(*)::int from recordings r where r.owner_id = p.id) as rekaman,
         (select count(*)::int from recording_chunks c join recordings r on r.id = c.recording_id where r.owner_id = p.id) as audio
  from profiles p
  where p.id ~ ${TEST_PROFILE}
    and not exists (select 1 from neon_auth."user" u where u.id::text = p.id)
    and not exists (select 1 from admin_roles a where a.user_id = p.id)
  order by p.created_at`;
const clients = await sql`
  select c.id, c.name, (select count(*)::int from recordings r where r.client_id = c.id) as rekaman
  from api_clients c
  where c.name ~ ${TEST_CLIENT} and c.created_by is null
  order by c.created_at`;

const ids = profiles.map((p) => p.id);
const clientIds = clients.map((c) => c.id);
const [extra] = await sql`
  select (select count(*)::int from brains where owner_id = any(${ids})) as brain,
         (select count(*)::int from workspaces where created_by = any(${ids})) as workspace,
         (select count(*)::int from brain_recordings br join recordings r on r.id = br.recording_id join brains b on b.id = br.brain_id
            where r.owner_id = any(${ids}) and not (b.owner_id = any(${ids}))) as di_brain_lain`;

console.log(`Profil tes: ${profiles.length} (${profiles.reduce((n, p) => n + p.rekaman, 0)} rekaman, ${extra.brain} brain, ${extra.workspace} workspace)`);
for (const p of profiles) console.log(`  - ${p.id} (${p.name}), ${p.rekaman} rekaman`);
console.log(`Aplikasi API tes: ${clients.length}`);
for (const c of clients) console.log(`  - ${c.name}, ${c.rekaman} rekaman`);

if (profiles.length === 0 && clients.length === 0) {
  console.log("Tidak ada sisa data tes.");
  process.exit(0);
}
const audio = profiles.reduce((n, p) => n + p.audio, 0);
if (audio > 0) {
  console.error(`Berhenti: ${audio} potongan audio di R2 terkait profil di atas. Tes tidak mengunggah audio, jadi periksa dulu secara manual.`);
  process.exit(1);
}
if (extra.di_brain_lain > 0) {
  console.error(`Berhenti: ${extra.di_brain_lain} rekaman tes dimuat di brain milik akun lain. Periksa dulu secara manual.`);
  process.exit(1);
}
if (!apply) {
  console.log("\nBelum ada yang dihapus. Jalankan lagi dengan --hapus untuk menghapus permanen.");
  process.exit(0);
}

const [deletedClients, deletedProfiles] = await sql.transaction((tx) => [
  // Rekaman yang dibuat lewat aplikasi tes tetapi milik profil yang tidak cocok pola dibiarkan; client_id-nya menjadi null.
  tx`delete from api_clients where id = any(${clientIds}) returning id`,
  tx`delete from profiles where id = any(${ids}) returning id`,
]);
console.log(`\nTerhapus: ${deletedProfiles.length} profil tes dan ${deletedClients.length} aplikasi API tes, beserta turunannya.`);
