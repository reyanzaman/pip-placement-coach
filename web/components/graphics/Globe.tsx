"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { JobCard } from "@/lib/types";

/** Orthographic globe centred on the user; job pins drop in as listings arrive. */
export function Globe({ jobs, center, size = 320, count }: { jobs: JobCard[]; center?: { lat?: number | null; lon?: number | null } | null; size?: number; count?: number }) {
  const reduce = useReducedMotion();
  const lat0 = ((center?.lat ?? 3) * Math.PI) / 180;
  const lon0 = center?.lon ?? 101.7;
  const R = 90;
  const proj = (lat: number, lon: number) => {
    const la = (lat * Math.PI) / 180, lo = ((lon - lon0) * Math.PI) / 180;
    const cosc = Math.sin(lat0) * Math.sin(la) + Math.cos(lat0) * Math.cos(la) * Math.cos(lo);
    return { x: 100 + R * Math.cos(la) * Math.sin(lo), y: 100 - R * (Math.cos(lat0) * Math.sin(la) - Math.sin(lat0) * Math.cos(la) * Math.cos(lo)), front: cosc > 0 };
  };
  // Pins: real coordinates when we have them, else a deterministic scatter near the centre (remote → orbit).
  const pins = jobs.slice(0, 40).map((j, i) => {
    if (j.lat != null && j.lon != null) { const p = proj(j.lat, j.lon); if (p.front) return { id: j.id, ...p, remote: j.remote }; }
    const a = (i * 137.5 * Math.PI) / 180, d = j.remote ? 96 : 10 + ((i * 7) % 40);
    return { id: j.id, x: 100 + d * Math.cos(a), y: 100 + d * Math.sin(a), front: true, remote: j.remote };
  });
  const meridians = [-60, -30, 0, 30, 60].map((d) => {
    const pts: string[] = [];
    for (let la = -90; la <= 90; la += 6) { const p = proj(la, lon0 + d); if (p.front) pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`); }
    return pts.join(" ");
  });
  const parallels = [-60, -30, 0, 30, 60].map((la) => {
    const pts: string[] = [];
    for (let lo = -180; lo <= 180; lo += 6) { const p = proj(la, lo); if (p.front) pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`); }
    return pts.join(" ");
  });
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} style={{ maxWidth: "100%", height: "auto" }} role="img" aria-label={`${count ?? jobs.length} listings found`}>
      <defs>
        <radialGradient id="globe" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#8f84ff" stopOpacity=".28" /><stop offset="1" stopColor="#5848e0" stopOpacity=".06" /></radialGradient>
      </defs>
      <circle cx="100" cy="100" r={R} fill="url(#globe)" stroke="var(--line-2)" />
      {[...meridians, ...parallels].map((p, i) => <polyline key={i} points={p} fill="none" stroke="var(--brand)" strokeOpacity=".16" />)}
      {!reduce && <motion.circle cx="100" cy="100" r={R} fill="none" stroke="var(--brand)" strokeOpacity=".4" animate={{ r: [R, R + 8], opacity: [0.5, 0] }} transition={{ duration: 2.4, repeat: Infinity }} />}
      <AnimatePresence>
        {pins.map((p, i) => (
          <motion.g key={p.id} initial={reduce ? { opacity: 0 } : { opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }}
            transition={reduce ? { duration: 0.2 } : { type: "spring", bounce: 0.45, duration: 0.6, delay: Math.min(i * 0.05, 1.5) }}>
            <path transform={`translate(${p.x - 5} ${p.y - 13})`} d="M5 13s-5-4.4-5-8a5 5 0 0 1 10 0c0 3.6-5 8-5 8z" fill={p.remote ? "var(--sky)" : "var(--mint)"} stroke="#fff" strokeWidth="1" />
          </motion.g>
        ))}
      </AnimatePresence>
      <circle cx="100" cy="100" r="5" fill="var(--brand)" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}
