"use client";
import { motion, useReducedMotion } from "motion/react";

/** A CV page with a scanning beam; lines "light up" as they're read. */
export function CvScan({ scanning = false, done = false, size = 120 }: { scanning?: boolean; done?: boolean; size?: number }) {
  const reduce = useReducedMotion();
  const lines = [22, 30, 40, 48, 56, 64, 74, 82, 90];
  const w = [44, 36, 56, 50, 58, 40, 54, 46, 30];
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 100 120" aria-hidden>
      <defs>
        <linearGradient id="beam" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#5848e0" stopOpacity="0" /><stop offset=".85" stopColor="#5848e0" stopOpacity=".35" /><stop offset="1" stopColor="#8f84ff" />
        </linearGradient>
        <clipPath id="page"><rect x="10" y="4" width="80" height="112" rx="8" /></clipPath>
      </defs>
      <rect x="10" y="4" width="80" height="112" rx="8" fill="var(--panel)" stroke="var(--line-2)" />
      <circle cx="26" cy="14" r="0" />
      <rect x="20" y="12" width="28" height="5" rx="2.5" fill="var(--ink)" opacity=".75" />
      {lines.map((y, i) => (
        <motion.rect key={y} x="20" y={y} height="3.5" rx="1.75" width={w[i]}
          initial={false}
          animate={{ fill: done ? "var(--mint)" : scanning ? ["var(--line-2)", "var(--brand)", "var(--line-2)"] : "var(--line-2)", opacity: done ? 0.8 : 1 }}
          transition={scanning && !reduce ? { duration: 1.6, repeat: Infinity, delay: (y / 120) * 1.6, times: [0, 0.1, 0.4] } : { duration: 0.3, delay: i * 0.04 }} />
      ))}
      {scanning && !reduce && (
        <g clipPath="url(#page)">
          <motion.g initial={{ y: -30 }} animate={{ y: 120 }} transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }}>
            <rect x="10" y="0" width="80" height="26" fill="url(#beam)" />
          </motion.g>
        </g>
      )}
      {done && (
        <motion.g initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", bounce: 0.5, duration: 0.5 }} style={{ originX: "80px", originY: "104px" }}>
          <circle cx="80" cy="104" r="13" fill="var(--mint)" />
          <path d="M74 104l4 4 8-8" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </motion.g>
      )}
    </svg>
  );
}
