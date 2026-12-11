"use client";
import { motion, useReducedMotion } from "motion/react";

/** Skill radar: what the selected jobs need (0–3) vs what you can show (0 none, 1 listed, 3 proven). */
export function Radar({ data, size = 360 }: { data: { skill: string; you: number; need: number }[]; size?: number }) {
  const reduce = useReducedMotion();
  const n = Math.max(3, data.length);
  const items = data.length >= 3 ? data : [...data, ...Array.from({ length: 3 - data.length }, (_, i) => ({ skill: "", you: 0, need: 0, k: i }))];
  const C = 150, R = 100;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [C + Math.cos(a) * R * (v / 3), C + Math.sin(a) * R * (v / 3)] as const;
  };
  const poly = (k: "you" | "need") => items.map((d, i) => pt(i, Math.max(0.15, d[k])).join(",")).join(" ");
  const zero = items.map((_, i) => pt(i, 0.01).join(",")).join(" ");
  return (
    <svg viewBox="0 0 300 300" width={size} height={size} style={{ maxWidth: "100%", height: "auto" }} role="img"
      aria-label={`Skill radar: ${data.map((d) => `${d.skill} need ${d.need}, you ${d.you}`).join("; ")}`}>
      {[1, 2, 3].map((l) => <polygon key={l} points={items.map((_, i) => pt(i, l).join(",")).join(" ")} fill="none" stroke="var(--line-2)" />)}
      {items.map((_, i) => { const [x, y] = pt(i, 3); return <line key={i} x1={C} y1={C} x2={x} y2={y} stroke="var(--line)" />; })}
      <motion.polygon fill="var(--amber)" fillOpacity=".14" stroke="var(--amber)" strokeWidth="2" strokeDasharray="5 4"
        initial={{ points: zero }} animate={{ points: poly("need") }} transition={reduce ? { duration: 0.2 } : { type: "spring", bounce: 0.15, duration: 1 }} />
      <motion.polygon fill="var(--brand)" fillOpacity=".28" stroke="var(--brand)" strokeWidth="2.5"
        initial={{ points: zero }} animate={{ points: poly("you") }} transition={reduce ? { duration: 0.2 } : { type: "spring", bounce: 0.15, duration: 1, delay: 0.25 }} />
      {items.map((d, i) => {
        const [x, y] = pt(i, 3.55);
        return d.skill ? <text key={i} x={x} y={y} textAnchor={x < C - 10 ? "end" : x > C + 10 ? "start" : "middle"} dominantBaseline="middle" fontSize="11" fontWeight="600" fill="var(--ink-2)">{d.skill.length > 16 ? d.skill.slice(0, 15) + "…" : d.skill}</text> : null;
      })}
    </svg>
  );
}
