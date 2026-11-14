"use client";

import { createAuthClient } from "@neondatabase/auth/next";

/** Klien login di browser; berbicara dengan /api/auth di aplikasi ini. */
export const authClient = createAuthClient();
