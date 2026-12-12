"use client";
import { motion, useReducedMotion } from "motion/react";

/** A stylised map with a pulsing radius ring that grows with the slider (log scale 5–500 km). */
export function MapRing({ km, anywhere }: { km: number; anywhere?: boolean }) {
  const reduce = useReducedMotion();
  const r = anywhere ? 92 : 14 + (Math.log(km / 5) / Math.log(100)) * 70;
  return (
    <svg viewBox="0 0 200 200" width="100%" height="100%" aria-hidden style={{ maxHeight: 200 }}>
      <defs>
        <pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" fill="none" stroke="var(--line)" /></pattern>
        <radialGradient id="ringfill"><stop offset="0" stopColor="var(--brand)" stopOpacity=".22" /><stop offset="1" stopColor="var(--brand)" stopOpacity=".04" /></radialGradient>
        <clipPath id="mapclip"><rect width="200" height="200" rx="20" /></clipPath>
      </defs>
      <g clipPath="url(#mapclip)">
        <rect width="200" height="200" fill="var(--panel-2)" />
        <rect width="200" height="200" fill="url(#grid)" />
        <path d="M-10 130 C 30 110, 60 150, 100 128 S 170 90, 210 110" stroke="var(--sky)" strokeOpacity=".35" strokeWidth="10" fill="none" />
        <path d="M30 -10 L60 80 L40 210 M140 -10 L120 90 L170 210 M-10 60 L210 70" stroke="var(--line-2)" strokeWidth="3" fill="none" />
        <motion.circle cx="100" cy="100" fill="url(#ringfill)" stroke="var(--brand)" strokeWidth="1.5" strokeDasharray="4 4"
          initial={false} animate={{ r }} transition={{ type: "spring", bounce: 0.2, duration: 0.5 }} />
        {!reduce && (
          <motion.circle cx="100" cy="100" fill="none" stroke="var(--brand)" strokeWidth="2"
            animate={{ r: [6, r], opacity: [0.6, 0] }} transition={{ duration: 2, repeat: Infinity, ease: "easeOut" }} />
        )}
        <circle cx="100" cy="100" r="7" fill="var(--brand)" stroke="var(--panel)" strokeWidth="3" />
      </g>
      <text x="100" y="188" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--ink-2)">{anywhere ? "Anywhere" : `${km} km`}</text>
    </svg>
  );
}
