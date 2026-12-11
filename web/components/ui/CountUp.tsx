"use client";
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

/** Animated number (writes textContent directly, so no re-render per frame). */
export function CountUp({ to, decimals = 0, suffix = "", duration = 1.1, className }: { to: number; decimals?: number; suffix?: string; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const c = animate(from.current, to, {
      duration: reduce ? 0 : duration, ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => { el.textContent = v.toFixed(decimals) + suffix; },
    });
    from.current = to;
    return () => c.stop();
  }, [to, decimals, suffix, duration, reduce]);
  return <span ref={ref} className={`num ${className ?? ""}`}>{(0).toFixed(decimals) + suffix}</span>;
}
