"use client";

import { createContext } from "react";

/**
 * Lompatan dari cap waktu ke transkrip (docs/PLAN.md bagian 40). Disediakan tab yang cap waktunya membuka tab Transkrip;
 * di luar tab itu cap waktu hanya memutar audio.
 */
export const TimeJumpContext = createContext<((ms: number) => void) | null>(null);
