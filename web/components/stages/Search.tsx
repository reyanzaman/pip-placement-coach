"use client";
import { AnimatePresence, motion } from "motion/react";
import { spring } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { JobCard, Step } from "@/lib/types";
import { Globe } from "../graphics/Globe";
import { Icon } from "../ui/Icon";
import { CountUp } from "../ui/CountUp";

export function StepList({ steps }: { steps: Step[] }) {
  return (
    <ol className="steps" aria-live="polite" aria-label="What Pip is doing">
      <AnimatePresence initial={false}>
        {steps.map((s, i) => (
          <motion.li key={`${i}-${s.tool}`} layout initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={spring}>
            <span className={`ic ${s.state}`} aria-hidden>
              {s.state === "running" ? <span className="spin" /> : <Icon name={s.state === "done" ? "check" : "alert"} size={15} />}
            </span>
            <span>
              <b>{s.label}</b>
              <span className="sr-only">: {s.state}</span>
              {s.summary && <span className="s" style={{ display: "block" }}>{s.summary}</span>}
            </span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}

/** Listing counts reported so far, read from step summaries like "23 live listings". */
const found = (steps: Step[]) => steps.reduce((n, s) => n + (s.state === "done" ? +(s.summary.match(/(\d+)\s+(?:live\s+)?listings/)?.[1] ?? 0) : 0), 0);

export function Search() {
  const { state } = usePip();
  if (!state) return null;
  const steps = state.steps ?? [];
  const n = state.jobs.length || found(steps);
  const pins: JobCard[] = state.jobs.length ? state.jobs
    : Array.from({ length: Math.min(40, n) }, (_, i) => ({ id: `p${i}`, remote: i % 5 === 4 }) as JobCard);
  const where = state.profile.anywhere ? "anywhere" : state.profile.location?.label;
  return (
    <div className="stack-lg">
      <div className="grid-2" style={{ alignItems: "center", gap: 32 }}>
        <div className="stack" style={{ gap: 12 }}>
          <span className="eyebrow">Step 2 · Search</span>
          <h1 className="display">Searching every board for you</h1>
          <p className="lead">Google Jobs, Adzuna, Remotive and more{where ? `, around ${where}` : ""}. Then Pip scores each listing against your skills.</p>
          <div className="row" style={{ gap: 24, marginTop: 8 }}>
            <div><b className="h2"><CountUp to={n} /></b><div className="small">listings found</div></div>
            <div><b className="h2"><CountUp to={steps.filter((s) => s.state === "done").length} /></b><div className="small">sources checked</div></div>
          </div>
        </div>
        <div style={{ display: "grid", placeItems: "center" }}>
          <Globe jobs={pins} center={state.profile.location} size={340} count={n} />
        </div>
      </div>
      {steps.length ? <StepList steps={steps} /> : <p className="sub" role="status">Starting the search…</p>}
      {!state.busy && state.stage === "search" && steps.some((s) => s.state === "error") && (
        <p className="small" role="status">Some sources didn&apos;t answer, so Pip used saved listings for them.</p>
      )}
    </div>
  );
}
