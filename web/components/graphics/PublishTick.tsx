"use client";
import { motion, useReducedMotion } from "motion/react";

/** Big tick with a confetti burst (published to GitHub). */
export function PublishTick({ size = 120 }: { size?: number }) {
  const reduce = useReducedMotion();
  const colors = ["#5848e0", "#0e9a68", "#b06a00", "#0a72c9", "#c4303c", "#8f84ff"];
  const bits = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    return { x: Math.cos(a) * (40 + (i % 3) * 10), y: Math.sin(a) * (40 + (i % 3) * 10), c: colors[i % colors.length], r: (i * 47) % 180 };
  });
  return (
    <svg width={size} height={size} viewBox="-60 -60 120 120" role="img" aria-label="Published">
      {!reduce && bits.map((b, i) => (
        <motion.rect key={i} width="6" height="3" rx="1" fill={b.c} initial={{ x: -3, y: -1.5, opacity: 1, rotate: 0 }}
          animate={{ x: b.x, y: b.y, opacity: 0, rotate: b.r }} transition={{ duration: 1.1, ease: "easeOut", delay: 0.25 }} />
      ))}
      <motion.circle r="30" fill="var(--mint)" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", bounce: 0.5, duration: 0.5 }} />
      <motion.path d="M-12 0 l8 8 l16 -16" stroke="#fff" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, delay: 0.25 }} />
    </svg>
  );
}

/** Build-progress bar made of blocks: todo → building → done → published. */
export function BuildBlocks({ status }: { status: string }) {
  const n = { todo: 0, building: 2, done: 3, published: 4 }[status] ?? 0;
  return (
    <svg viewBox="0 0 120 24" width="120" height="24" role="img" aria-label={`Progress: ${status}`}>
      {[0, 1, 2, 3].map((i) => (
        <motion.rect key={i} x={i * 30} y="4" width="26" height="16" rx="5" initial={false}
          animate={{ fill: i < n ? (n === 4 ? "var(--mint)" : "var(--brand)") : "var(--bg-2)" }} transition={{ delay: i * 0.08 }} />
      ))}
    </svg>
  );
}
