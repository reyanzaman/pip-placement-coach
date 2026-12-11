"use client";
import { motion, useReducedMotion } from "motion/react";

/** Small header illustrations for stages that don't have a bigger graphic. */
export function LanesArt() {
  const reduce = useReducedMotion();
  const lanes = ["var(--faint)", "var(--sky)", "var(--amber)", "var(--mint)"];
  return (
    <svg viewBox="0 0 220 160" width="100%" height="100%" aria-hidden>
      {lanes.map((c, i) => (
        <g key={i}>
          <rect x={10 + i * 52} y="20" width="44" height="120" rx="10" fill="var(--bg-2)" />
          <rect x={18 + i * 52} y="28" width="28" height="4" rx="2" fill={c} />
        </g>
      ))}
      {[0, 1, 2].map((k) => (
        <motion.rect key={k} width="36" height="22" rx="6" fill="var(--panel)" stroke="var(--line-2)" y={44 + k * 30}
          initial={{ x: 14 }} animate={reduce ? { x: 14 + k * 52 } : { x: [14, 14 + 52 * (k + 1), 14 + 52 * (k + 1)] }}
          transition={{ duration: 2.4, delay: k * 0.4, repeat: reduce ? 0 : Infinity, repeatDelay: 1.2, times: [0, 0.6, 1] }} />
      ))}
    </svg>
  );
}

export function JobsArt() {
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 220 160" width="100%" height="100%" aria-hidden>
      {[0, 1, 2].map((i) => (
        <motion.g key={i} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.15, type: "spring", bounce: 0, duration: 0.5 }}>
          <rect x={20 + i * 14} y={22 + i * 34} width="170" height="40" rx="12" fill="var(--panel)" stroke="var(--line-2)" />
          <circle cx={44 + i * 14} cy={42 + i * 34} r="10" fill="none" stroke="var(--bg-2)" strokeWidth="4" />
          <motion.circle cx={44 + i * 14} cy={42 + i * 34} r="10" fill="none" stroke={["var(--mint)", "var(--amber)", "var(--brand)"][i]} strokeWidth="4" strokeLinecap="round"
            strokeDasharray="63" initial={{ strokeDashoffset: 63 }} animate={{ strokeDashoffset: 63 * (1 - [0.8, 0.5, 0.65][i]) }} transition={{ delay: 0.4 + i * 0.15, duration: reduce ? 0.2 : 1 }}
            transform={`rotate(-90 ${44 + i * 14} ${42 + i * 34})`} />
          <rect x={62 + i * 14} y={34 + i * 34} width="80" height="6" rx="3" fill="var(--ink)" opacity=".7" />
          <rect x={62 + i * 14} y={46 + i * 34} width="50" height="5" rx="2.5" fill="var(--line-2)" />
        </motion.g>
      ))}
    </svg>
  );
}
