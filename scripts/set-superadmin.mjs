// Menjadikan satu akun superadmin (docs/PLAN.md bagian 41). Dijalankan pemilik di laptopnya sendiri:
//   node --env-file=.env.local scripts/set-superadmin.mjs email@contoh.com
// Orangnya harus sudah pernah masuk ke Soedirman-Talx (punya profil). Superadmin tidak bisa diangkat dari aplikasi.
import { neon } from "@neondatabase/serverless";

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("Pakai: node --env-file=.env.local scripts/set-superadmin.mjs email@contoh.com");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL belum diisi di .env.local");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const [user] = await sql`
  select p.id, p.name from neon_auth."user" u join profiles p on p.id = u.id::text
  where lower(u.email) = ${email}`;
if (!user) {
  console.error("Akun dengan email itu belum ada. Masuk sekali ke Soedirman-Talx dulu, lalu jalankan lagi.");
  process.exit(1);
}
await sql`
  insert into admin_roles (user_id, level, permissions) values (${user.id}, 'superadmin', '{}')
  on conflict (user_id) do update set level = 'superadmin', permissions = '{}', updated_at = now()`;
console.log(`${user.name} sekarang superadmin.`);
