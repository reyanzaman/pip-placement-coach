"use client";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { api } from "@/lib/api";
import { spring, stagger } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { Choice, Decision, JobCard } from "@/lib/types";
import { ChanceDial } from "../graphics/ChanceDial";
import { Radar } from "../graphics/Radar";
import { Button } from "../ui/Button";
import { CountUp } from "../ui/CountUp";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { Logo } from "./Jobs";

const IMP = { critical: "warn", high: "miss", preferred: "neutral" } as const;
const LEVEL = ["None", "Listed", "Listed", "Proven"];

function DecisionCard({ job, d, choice, onChoice, i }: { job: JobCard | undefined; d: Decision; choice: Choice; onChoice: (c: Choice) => void; i: number }) {
  return (
    <motion.article className="card decision" layoutId={job ? `job-${job.id}` : undefined} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={stagger(i, 0.08)}>
      <div className="row" style={{ flexWrap: "nowrap" }}>
        {job && <Logo job={job} size={44} />}
        <div style={{ minWidth: 0, flex: 1 }}>
          <h3 className="h4" style={{ fontSize: "var(--t-17)" }}>{job?.title ?? "Job"}</h3>
          <div className="small">{job?.company}{job?.location ? ` · ${job.location}` : ""}</div>
        </div>
        <span className="band" data-b={d.now.band}>{d.now.band}</span>
      </div>
      <div className="dials">
        <ChanceDial value={d.now.chance} range={d.now.range} label="Apply now" tone="muted" />
        <span className="arrow" aria-hidden>→</span>
        <ChanceDial value={d.prepared.chance} range={d.prepared.range} label="After preparing" tone="mint" />
      </div>
      <p className="small" style={{ textAlign: "center" }}>
        {d.gain > 0 ? <>Preparing adds about <b className="num" style={{ color: "var(--mint-ink)" }}>+<CountUp to={d.gain} decimals={1} /> points</b> in about {d.prep_days} days.</> : "Preparing wouldn't change much here."}
      </p>
      {d.now.stops.length > 0 && d.now.stops.map((s) => <div key={s} className="warn" style={{ display: "flex", gap: 8, padding: "8px 12px", borderRadius: 10, background: "var(--red-soft)", color: "var(--red-ink)", fontSize: 13 }} role="note"><Icon name="alert" size={15} />{s}</div>)}
      {d.drivers.length > 0 && (
        <div>
          <div className="tiny" style={{ marginBottom: 6, fontWeight: 600 }}>What moves the number</div>
          <div className="bars">
            {d.drivers.map((x) => (
              <div className="bar" key={x.label}>
                <span>{x.label}</span>
                <span className="track"><motion.span className="fill" style={{ background: "var(--mint)" }} initial={{ scaleX: 0 }} animate={{ scaleX: Math.min(1, x.gain / 30) }} transition={{ ...spring, duration: 0.8 }} /></span>
                <span className="num tiny">+{x.gain} pts</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {d.gaps.length > 0 && (
        <div>
          <div className="tiny" style={{ marginBottom: 6, fontWeight: 600 }}>Gaps</div>
          <div className="chips" style={{ gap: 4 }}>{d.gaps.map((g) => <span key={g.skill} className={`pill ${IMP[g.importance]}`}>{g.skill} · {g.importance}</span>)}</div>
        </div>
      )}
      <div className="row spread" style={{ borderTop: "1px solid var(--line)", paddingTop: 16 }}>
        <span className="small">Your choice</span>
        <Segmented<Choice> label={`Plan for ${job?.title ?? "job"}`} value={choice} onChange={onChoice} options={[{ value: "apply", label: "Apply now" }, { value: "prepare", label: "Prepare first" }]} />
      </div>
    </motion.article>
  );
}

export function AnalysisStage() {
  const { state, act, pending } = usePip();
  const a = state?.analysis;
  const [choices, setChoices] = useState<Record<string, Choice>>(() => {
    const out: Record<string, Choice> = {};
    for (const [id, d] of Object.entries(a?.decisions ?? {})) out[id] = state?.plan?.[id] ?? (d.gain >= 5 ? "prepare" : "apply");
    return out;
  });
  if (!state || !a) {
    return <div className="soon"><p className="h4">No analysis yet</p><p className="small">Pick some jobs on the board first.</p></div>;
  }
  const byId = Object.fromEntries(state.jobs.map((j) => [j.id, j]));
  const gaps = a.radar.filter((r) => r.need > r.you);
  const prep = Object.values(choices).filter((c) => c === "prepare").length;
  return (
    <div className="stack-lg">
      <header className="stack" style={{ gap: 12 }}>
        <span className="eyebrow">Step 3 · Analysis</span>
        <h1 className="display">Where you stand</h1>
        <p className="lead" style={{ maxWidth: 680 }}>Your skills and evidence against {a.summary.jobs} job{a.summary.jobs === 1 ? "" : "s"}. Chances are Pip&apos;s <b>estimate of an interview callback</b>, computed in code from fit, evidence, experience and eligibility. They&apos;re a guide, not a promise.</p>
      </header>

      <div className="kpis">
        <div className="kpi"><b><CountUp to={a.summary.avg_now} decimals={1} suffix="%" /></b><span>Average chance now</span></div>
        <div className="kpi"><b style={{ color: "var(--mint-ink)" }}><CountUp to={a.summary.avg_prepared} decimals={1} suffix="%" /></b><span>After preparing</span></div>
        <div className="kpi"><b><CountUp to={a.summary.gaps} /></b><span>Skill gaps</span></div>
        <div className="kpi"><b><CountUp to={a.summary.prep_days} /></b><span>Days to prepare (est.)</span></div>
      </div>

      <div className="grid-2" style={{ alignItems: "start" }}>
        <section className="card" aria-labelledby="radar-h">
          <h2 id="radar-h" className="card-title">Skill radar</h2>
          <div style={{ display: "grid", placeItems: "center" }}><Radar data={a.radar} /></div>
          <div className="row small" style={{ justifyContent: "center" }}>
            <span className="row tight"><i style={{ width: 14, height: 4, borderRadius: 2, background: "var(--brand)", display: "inline-block" }} />You</span>
            <span className="row tight"><i style={{ width: 14, height: 4, borderRadius: 2, background: "var(--amber)", display: "inline-block" }} />Jobs need</span>
          </div>
        </section>
        <div className="stack">
          <section className="card" aria-labelledby="gap-h">
            <h2 id="gap-h" className="card-title">Gaps to close</h2>
            {gaps.length ? (
              <div className="bars">
                {gaps.map((g, i) => (
                  <div className="bar" key={g.skill} aria-label={`${g.skill}: need level ${g.need} of 3, you ${LEVEL[g.you]}`}>
                    <span style={{ fontWeight: 600 }}>{g.skill}</span>
                    <span className="track">
                      <motion.span className="fill" style={{ background: "color-mix(in srgb, var(--amber) 45%, transparent)" }} initial={{ scaleX: 0 }} animate={{ scaleX: g.need / 3 }} transition={stagger(i, 0.06)} />
                      <motion.span className="fill" style={{ background: "var(--brand)" }} initial={{ scaleX: 0 }} animate={{ scaleX: g.you / 3 }} transition={{ ...stagger(i, 0.06), delay: 0.3 + i * 0.06 }} />
                    </span>
                    <span className="tiny">{["", "preferred", "high", "critical"][g.need]}</span>
                  </div>
                ))}
              </div>
            ) : <p className="small">No gaps against these jobs. Nice.</p>}
          </section>
          <section className="card" aria-labelledby="str-h">
            <h2 id="str-h" className="card-title">Strengths</h2>
            {a.strengths.length ? <ul className="stack" style={{ gap: 6, margin: 0, paddingLeft: 18 }}>{a.strengths.map((s) => <li key={s} className="small" style={{ color: "var(--ink-2)" }}>{s}</li>)}</ul>
              : <p className="small">Nothing proven yet. A project or two will change that.</p>}
            <hr className="divider" />
            <p className="small"><b style={{ color: "var(--ink)" }}>Experience:</b> {Math.round(a.experience.months)} months{a.experience.entries != null ? ` across ${a.experience.entries} role${a.experience.entries === 1 ? "" : "s"} on your CV` : ""}.</p>
          </section>
        </div>
      </div>

      <section className="stack" aria-labelledby="dec-h">
        <div className="row spread">
          <h2 id="dec-h" className="h3">Apply now, or prepare first?</h2>
          <span className="small">Pip suggests preparing when it adds 5+ points.</span>
        </div>
        <div className="grid-2">
          {Object.entries(a.decisions).map(([id, d], i) => (
            <DecisionCard key={id} job={byId[id]} d={d} i={i} choice={choices[id] ?? "apply"} onChoice={(c) => setChoices((x) => ({ ...x, [id]: c }))} />
          ))}
        </div>
      </section>

      <AnimatePresence>
        <motion.div className="footer-bar" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
          <span className="small">{prep ? `${prep} to prepare, ${Object.keys(choices).length - prep} to apply now` : "Apply to all now"}</span>
          <Button variant="primary" disabled={pending} onClick={() => act(() => api.plan(choices))}>Continue<Icon name="arrow" /></Button>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
