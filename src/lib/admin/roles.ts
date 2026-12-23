import { z } from "zod";

/** Peran pengelola aplikasi (docs/PLAN.md bagian 41). */
export const ADMIN_PERMISSIONS = ["apps", "users"] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const PERMISSION_LABEL: Record<AdminPermission, string> = {
  apps: "Aplikasi API",
  users: "Pengguna",
};

export interface AdminRole {
  level: "superadmin" | "admin";
  permissions: AdminPermission[];
}

/** Superadmin boleh semuanya; admin hanya bidang yang diberikan kepadanya. */
export function adminCan(role: AdminRole | null, need: AdminPermission | "superadmin"): boolean {
  if (!role) return false;
  if (role.level === "superadmin") return true;
  return need !== "superadmin" && role.permissions.includes(need);
}

export const adminRoleRow = z.object({
  level: z.enum(["superadmin", "admin"]),
  permissions: z.array(z.string()).transform((list) => list.filter((p): p is AdminPermission => (ADMIN_PERMISSIONS as readonly string[]).includes(p))),
});

/** Scope Open API yang bisa diizinkan untuk sebuah aplikasi. */
export const API_SCOPES = ["recordings:write", "recordings:read"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const SCOPE_LABEL: Record<ApiScope, string> = {
  "recordings:write": "Membuat rekaman",
  "recordings:read": "Membaca status dan intisari rekaman",
};

/**
 * Alamat redirect OAuth: harus https, kecuali localhost untuk pengembangan. Tanpa fragmen (#), sesuai OAuth 2.0.
 */
export function isValidRedirectUri(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
}

/** Isian formulir aplikasi di halaman admin. */
export const clientInput = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(300).default(""),
    redirectUris: z
      .array(z.string().trim())
      .min(1)
      .max(10)
      .refine((list) => list.every(isValidRedirectUri))
      .transform((list) => [...new Set(list)]),
    scopes: z
      .array(z.enum(API_SCOPES))
      .min(1)
      .transform((list) => [...new Set(list)]),
    dailyRecordingLimit: z.number().int().min(0).max(10000),
  })
  .strict();
export type ClientInput = z.output<typeof clientInput>;

export const grantInput = z
  .object({
    email: z.string().trim().email().max(320),
    permissions: z
      .array(z.enum(ADMIN_PERMISSIONS))
      .min(1)
      .transform((list) => [...new Set(list)]),
  })
  .strict();
