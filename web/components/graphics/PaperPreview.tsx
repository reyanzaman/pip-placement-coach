"use client";
import { motion } from "motion/react";
import type { Template } from "@/lib/types";

/** Thumbnail of a résumé template (also the "paper" art for the CV stage). */
export function PaperPreview({ template, accent = "#5848e0", width = 96 }: { template: Template; accent?: string; width?: number | string }) {
  const twoCol = template === "modern";
  const serif = template === "elegant";
  const dense = template === "compact";
  const gap = dense ? 7 : 9;
  const rows = Array.from({ length: dense ? 11 : 8 }, (_, i) => 40 + i * gap);
  return (
    <motion.svg viewBox="0 0 100 130" width={width} style={{ height: "auto" }} aria-hidden layout>
      <rect x="2" y="2" width="96" height="126" rx="5" fill="#fff" stroke="rgba(0,0,0,.12)" />
      {twoCol && <rect x="2" y="2" width="30" height="126" rx="5" fill={accent} opacity=".12" />}
      <rect x={twoCol ? 38 : serif ? 30 : 10} y="12" width={serif ? 40 : 46} height="7" rx="2" fill={template === "classic" ? "#1d1d1f" : accent} />
      <rect x={twoCol ? 38 : serif ? 35 : 10} y="23" width="30" height="3" rx="1.5" fill="#9a9aa6" />
      {template === "classic" && <rect x="10" y="31" width="80" height="1.2" fill={accent} />}
      {serif && <rect x="20" y="31" width="60" height=".8" fill="#1d1d1f" />}
      {rows.map((y, i) => (
        <rect key={y} x={twoCol ? 38 : 10} y={y} width={(i % 3 === 0 ? 30 : 52 - (i % 2) * 10) + (twoCol ? -4 : 20)} height={i % 3 === 0 ? 3.5 : 2.5} rx="1.2"
          fill={i % 3 === 0 ? accent : "#c4c4cc"} opacity={i % 3 === 0 ? 0.9 : 1} />
      ))}
      {twoCol && [40, 50, 60, 70, 80].map((y) => <rect key={y} x="8" y={y} width="18" height="2.5" rx="1.2" fill={accent} opacity=".5" />)}
    </motion.svg>
  );
}
