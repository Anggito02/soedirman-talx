import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/page";
import { adminCan } from "@/lib/admin/roles";

/** `/admin` membuka bagian pertama yang boleh dikelola. */
export default async function AdminPage() {
  const { role } = await requireAdmin();
  redirect(adminCan(role, "apps") ? "/admin/aplikasi" : adminCan(role, "users") ? "/admin/pengguna" : "/admin/admin");
}
