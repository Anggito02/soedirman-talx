import { env } from "cloudflare:workers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getSessionUser, type SessionUser } from "./server";

/** Untuk halaman yang membutuhkan login: pengguna dari sesi server, atau dialihkan ke /masuk. */
export const requirePageUser = cache(async (): Promise<{ user: SessionUser; databaseUrl: string }> => {
  const user = await getSessionUser();
  if (!user) redirect("/masuk");
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL belum diisi");
  return { user, databaseUrl };
});
