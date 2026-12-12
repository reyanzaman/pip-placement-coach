"use client";
import { AnimatePresence, motion } from "motion/react";
import { spring } from "@/lib/motion";
import { api } from "@/lib/api";
import { usePip } from "@/lib/store";
import type { JobCard, Step } from "@/lib/types";
import { Globe } from "../graphics/Globe";
import { Icon } from "../ui/Icon";
import { CountUp } from "../ui/CountUp";
import { Button } from "../ui/Button";
import { StepLoader, Working, type LoadStep } from "../ui/Controls";
import { useState } from "react";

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

/** Step 2: a full-size loader showing exactly what the search is doing, then the job board takes over. */
export function Search() {
  const { state, act, go, pending } = usePip();
  const [retrying, setRetrying] = useState(false);
  if (!state) return null;
  const steps = state.steps ?? [];
  const n = state.jobs.length || found(steps);
  const pins: JobCard[] = state.jobs.length ? state.jobs
    : Array.from({ length: Math.min(40, n) }, (_, i) => ({ id: `p${i}`, remote: i % 5 === 4 }) as JobCard);
  const where = state.profile.anywhere ? "anywhere" : state.profile.location?.label;
  const failed = !state.busy && steps.some((s) => s.tool === "error");
  const seen = new Map<string, number>();
  const items: LoadStep[] = steps.map((s) => {
    const k = seen.get(s.label) ?? 0;
    seen.set(s.label, k + 1);
    return { label: k ? `${s.label} (${k + 1})` : s.label, detail: s.summary || undefined,
             state: s.state === "done" ? "done" : s.state === "running" ? "doing" : "error" };
  });
  if (!items.length) items.push({ label: "Starting the search", detail: where ? `around ${where}` : undefined, state: "doing" });
  if (!steps.some((s) => s.tool === "match") && !failed) items.push({ label: "Matching and scoring every listing", detail: "against your skills, in code", state: "todo" });
  const retry = async () => { setRetrying(true); await act(() => api.search([])); setRetrying(false); };
  return (
    <StepLoader full title={failed ? "The search hit a problem" : "Searching every board for you"} steps={items}
      note={
        <div className="stack" style={{ justifyItems: "center", gap: 12 }}>
          <Globe jobs={pins} center={state.profile.location} size={220} count={n} />
          <div className="row" style={{ gap: 24, justifyContent: "center" }}>
            <div><b className="h3 num"><CountUp to={n} /></b><div className="small">listings found</div></div>
            <div><b className="h3 num"><CountUp to={steps.filter((s) => s.state === "done").length} /></b><div className="small">sources checked</div></div>
          </div>
          {failed ? (
            <div className="row" style={{ justifyContent: "center" }}>
              <Button variant="primary" onClick={retry} disabled={pending}>{retrying ? <Working label="Restarting the search…" /> : "Try the search again"}</Button>
              <Button onClick={() => go("brief")}>Edit my brief</Button>
            </div>
          ) : (
            <span>Google Jobs, Adzuna, Remotive and more{where ? `, around ${where}` : ""}. Sources that don&apos;t answer fall back to saved listings.</span>
          )}
        </div>
      } />
  );
}
