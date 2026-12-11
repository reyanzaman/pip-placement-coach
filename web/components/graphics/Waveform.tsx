"use client";
import { motion, useReducedMotion } from "motion/react";

/** Voice waveform: animates while listening or speaking; flat when idle. */
export function Waveform({ active, tone = "brand", bars = 24 }: { active: boolean; tone?: "brand" | "red"; bars?: number }) {
  const reduce = useReducedMotion();
  return (
    <div className="wave" aria-hidden>
      {Array.from({ length: bars }, (_, i) => {
        const peak = 14 + ((i * 37) % 46);
        return (
          <motion.i key={i} style={{ height: 64, background: tone === "red" ? "var(--red)" : undefined, originY: 0.5 }}
            animate={active && !reduce ? { scaleY: [0.12, peak / 64, 0.2, (peak * 0.6) / 64, 0.12] } : { scaleY: 0.1 }}
            transition={active ? { duration: 0.9 + (i % 5) * 0.12, repeat: Infinity, delay: i * 0.03 } : { duration: 0.3 }} />
        );
      })}
    </div>
  );
}

/** Readiness meter (0–100). */
export function Readiness({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row spread"><span className="small">Interview readiness</span><b className="num">{Math.round(v)}%</b></div>
      <div className="progress" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label="Interview readiness">
        <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: v / 100 }} transition={{ type: "spring", bounce: 0, duration: 0.8 }} />
      </div>
    </div>
  );
}
