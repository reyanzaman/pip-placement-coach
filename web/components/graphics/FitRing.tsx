"use client";
import { motion, useReducedMotion } from "motion/react";

/** Animated ring for skill fit (0–1). */
export function FitRing({ value, size = 56, label }: { value: number; size?: number; label?: string }) {
  const reduce = useReducedMotion();
  const r = 22, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value || 0));
  const color = v >= 0.7 ? "var(--mint)" : v >= 0.4 ? "var(--amber)" : "var(--red)";
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" role="img" aria-label={label ?? `Skill fit ${Math.round(v * 100)}%`}>
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--bg-2)" strokeWidth="6" />
      <motion.circle cx="28" cy="28" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={c} transform="rotate(-90 28 28)"
        initial={{ strokeDashoffset: c }} whileInView={{ strokeDashoffset: c * (1 - v) }} viewport={{ once: true }}
        transition={reduce ? { duration: 0.2 } : { type: "spring", bounce: 0, duration: 1.1 }} />
      <text x="28" y="32" textAnchor="middle" fontSize="13" fontWeight="750" fill="var(--ink)">{Math.round(v * 100)}%</text>
    </svg>
  );
}
