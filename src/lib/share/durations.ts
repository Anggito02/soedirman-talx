/** Pilihan masa berlaku link berbagi (docs/PLAN.md bagian 27). Tidak ada link tanpa batas; paling lama 30 hari. */

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

export const SHARE_DURATIONS = {
  "1h": { ms: HOUR },
  "6h": { ms: 6 * HOUR },
  "24h": { ms: DAY },
  "3d": { ms: 3 * DAY },
  "7d": { ms: 7 * DAY },
  "30d": { ms: 30 * DAY },
} as const;

export type ShareDuration = keyof typeof SHARE_DURATIONS;
export const SHARE_DURATION_KEYS = Object.keys(SHARE_DURATIONS) as [ShareDuration, ...ShareDuration[]];
export const DEFAULT_SHARE_DURATION: ShareDuration = "7d";

/** Paling banyak link aktif per rekaman. */
export const MAX_ACTIVE_LINKS = 20;

/** Token di URL: 32 byte acak dalam base64url (43 huruf), sama dengan token undangan. */
export const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
