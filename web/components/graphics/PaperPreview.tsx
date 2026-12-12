"use client";
import { motion } from "motion/react";
import type { Template } from "@/lib/types";

const INK = "#2b2f36", LINE = "#cfd3da", DATE = "#a3a8b3";

/** Thumbnail of a résumé design, drawn to match the real template (also the "paper" art for the CV stage). */
export function PaperPreview({ template, accent = "#5848e0", width = 96 }: { template: Template; accent?: string; width?: number | string }) {
  const modern = template === "modern", compact = template === "compact", elegant = template === "elegant";
  const x0 = compact ? 8 : modern ? 10 : 12, x1 = 100 - x0, w = x1 - x0;
  const gap = compact ? 2.6 : 3.4;
  // Header
  const head = modern ? (
    <>
      <rect x="2" y="2" width="96" height="27" rx="5" fill={accent} />
      <rect x="2" y="20" width="96" height="9" fill={accent} />
      <rect x={x0} y="9" width="40" height="5.5" rx="1.5" fill="#fff" />
      <rect x={x0} y="17" width="24" height="2.6" rx="1.2" fill="#fff" opacity=".75" />
      <rect x={x0} y="22.5" width="58" height="1.8" rx=".9" fill="#fff" opacity=".5" />
    </>
  ) : compact ? (
    <>
      <rect x={x0} y="8" width="40" height="5.5" rx="1.5" fill={accent} />
      <rect x={x0} y="16" width="22" height="2.4" rx="1.2" fill={INK} />
      <rect x={x0} y="20.5" width="70" height="1.8" rx=".9" fill={DATE} />
      <rect x={x0} y="25" width={w} height="1.4" fill={accent} />
    </>
  ) : (
    <>
      <rect x={50 - (elegant ? 22 : 24)} y="9" width={elegant ? 44 : 48} height={elegant ? 4.6 : 6} rx="1.5" fill={elegant ? "#55585f" : INK} />
      <rect x="38" y={elegant ? 17 : 18} width="24" height="2.4" rx="1.2" fill={accent} opacity={elegant ? 0.85 : 1} />
      <rect x="22" y={elegant ? 22 : 22.5} width="56" height="1.8" rx=".9" fill={DATE} />
      {elegant && <rect x={x0} y="27.5" width={w} height=".6" fill={accent} />}
    </>
  );
  // Body: sections with a heading, then items (bold title + date on the right, bullets)
  let y = modern ? 34 : compact ? 30 : 32;
  const body: React.ReactNode[] = [];
  const sections = compact ? [3, 2, 2, 2, 1] : [2, 1, 2, 1];
  sections.forEach((items, s) => {
    if (y > 108) return; // stop at the bottom margin of the sheet
    const hy = y;
    if (modern) {
      body.push(<rect key={`h${s}`} x={x0} y={hy} width={w} height="4.6" fill={accent} opacity=".12" />, <rect key={`b${s}`} x={x0} y={hy} width="1.4" height="4.6" fill={accent} />,
        <rect key={`t${s}`} x={x0 + 3.5} y={hy + 1.4} width="16" height="1.8" rx=".9" fill={accent} />);
      y += 7;
    } else if (compact) {
      body.push(<rect key={`t${s}`} x={x0} y={hy} width="16" height="1.8" rx=".9" fill={accent} />, <rect key={`r${s}`} x={x0} y={hy + 3} width={w} height=".4" fill={LINE} />);
      y += 4.6;
    } else if (elegant) {
      body.push(<rect key={`t${s}`} x="40" y={hy} width="20" height="2" rx="1" fill={accent} opacity=".9" />);
      y += 4.8;
    } else {
      body.push(<rect key={`t${s}`} x={x0} y={hy} width="18" height="2.6" rx="1" fill={INK} />, <rect key={`r${s}`} x={x0} y={hy + 3.8} width={w} height=".9" fill={INK} />);
      y += 6.6;
    }
    for (let i = 0; i < items && y < 116; i++) {
      body.push(<rect key={`i${s}${i}`} x={x0} y={y} width={compact ? 34 : 24} height="2.2" rx="1" fill={INK} />,
        <rect key={`d${s}${i}`} x={x1 - 14} y={y} width="14" height="1.8" rx=".9" fill={modern ? accent : DATE} />);
      y += gap;
      if (!compact) { body.push(<rect key={`o${s}${i}`} x={x0} y={y} width="20" height="1.6" rx=".8" fill={DATE} />); y += gap - 0.6; }
      for (let l = 0; l < 2; l++) {
        body.push(<rect key={`l${s}${i}${l}`} x={x0 + 3} y={y} width={w - 3 - (l % 2) * 18} height="1.6" rx=".8" fill={LINE} />);
        y += gap - 0.6;
      }
      y += compact ? 0.8 : 1.6;
    }
    y += compact ? 1.4 : 2.4;
  });
  return (
    <motion.svg viewBox="0 0 100 130" width={width} style={{ height: "auto", display: "block" }} aria-hidden>
      <rect x="2" y="2" width="96" height="126" rx="5" fill="#fff" stroke="rgba(0,0,0,.12)" />
      <motion.g key={template} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
        {head}
        {body}
      </motion.g>
    </motion.svg>
  );
}
