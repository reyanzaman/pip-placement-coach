"use client";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { spring, stagger } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { JobCard } from "@/lib/types";
import { FitRing } from "../graphics/FitRing";
import { JobsArt } from "../graphics/StageArt";
import { Button } from "../ui/Button";
import { Check, NumberField, Select, Working } from "../ui/Controls";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { StageHead } from "../ui/StageHead";

type Sort = "chance" | "fit" | "distance" | "newest";

export function Logo({ job, size = 48 }: { job: Pick<JobCard, "logo" | "company">; size?: number }) {
  const [bad, setBad] = useState(false);
  const hue = [...(job.company || "?")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span className="logo" style={{ width: size, height: size, background: job.logo && !bad ? "#fff" : `linear-gradient(135deg, hsl(${hue} 70% 58%), hsl(${(hue + 40) % 360} 65% 42%))` }} aria-hidden>
      {job.logo && !bad ? <img src={job.logo} alt="" onError={() => setBad(true)} loading="lazy" referrerPolicy="no-referrer" /> : (job.company || "?").trim()[0]?.toUpperCase()}
    </span>
  );
}

const Pills = ({ items, kind, max = 4 }: { items: string[]; kind: "have" | "miss"; max?: number }) =>
  items.length ? (
    <div className="chips" style={{ gap: 4 }}>
      {items.slice(0, max).map((s) => <span key={s} className={`pill ${kind}`}>{kind === "have" ? "✓" : "+"} {s}</span>)}
      {items.length > max && <span className="pill neutral">+{items.length - max}</span>}
    </div>
  ) : null;

function Card({ job, on, toggle, i }: { job: JobCard; on: boolean; toggle: () => void; i: number }) {
  const facts = [job.location, job.distance_km != null && !job.remote ? `${Math.round(job.distance_km)} km away` : "", job.remote ? "Remote" : "", job.salary, job.posted && `Posted ${job.posted}`].filter(Boolean);
  return (
    <motion.article layout layoutId={`job-${job.id}`} className={`card job ${on ? "on" : ""}`} onClick={toggle}
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={stagger(i, 0.03)}
      aria-label={`${job.title} at ${job.company}`}>
      <span className="cb"><Check checked={on} onChange={toggle} label={`Select ${job.title} at ${job.company}`} hideLabel /></span>
      <div className="job-top" style={{ paddingRight: 36 }}>
        <Logo job={job} />
        <div style={{ minWidth: 0 }}>
          <h3>{job.title}</h3>
          <div className="co">{job.company}</div>
        </div>
      </div>
      <div className="facts">{facts.map((f) => <span key={String(f)}>{f}</span>)}</div>
      <div className="metrics">
        <FitRing value={job.fit} />
        <div className="stack" style={{ gap: 4 }}>
          <div className="row tight"><b className="h4 num">{job.chance}%</b><span className="band" data-b={job.band}>{job.band}</span></div>
          <span className="tiny">estimated interview-callback chance</span>
        </div>
      </div>
      <Pills items={job.have} kind="have" />
      <Pills items={job.missing} kind="miss" />
      {[...job.scam_flags.map((f) => `Possible scam: ${f}`), ...job.stops.filter((s) => !s.startsWith("Possible scam"))].map((w) => (
        <div key={w} className="warn" role="note"><Icon name="alert" size={14} />{w}</div>
      ))}
      <div className="row spread tiny">
        <span>{job.source}</span>
        {job.url && <a href={job.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="row tight" style={{ minHeight: 32 }}>Listing<Icon name="ext" size={13} /></a>}
      </div>
    </motion.article>
  );
}

export function Jobs() {
  const { state, act, pending } = usePip();
  const jobs = useMemo(() => state?.jobs ?? [], [state?.jobs]);
  const [sel, setSel] = useState<Set<string>>(new Set(state?.selected ?? []));
  const [top, setTop] = useState<number | null>(null);  // "Show top N" after every filter and the sort; empty = all
  const [remote, setRemote] = useState<"any" | "remote" | "onsite">("any");
  const [country, setCountry] = useState("all");
  const [sort, setSort] = useState<Sort>("chance");

  const countries = useMemo(() => [...new Set(jobs.map((j) => j.country).filter(Boolean))].sort(), [jobs]);
  const shown = useMemo(() => {
    const out = jobs.filter((j) => (remote === "any" || (remote === "remote") === j.remote) && (country === "all" || j.country === country));
    const key: Record<Sort, (j: JobCard) => number> = {
      chance: (j) => -j.chance, fit: (j) => -j.fit, distance: (j) => j.remote ? 1e6 : j.distance_km ?? 1e5, newest: (j) => -(Date.parse(j.posted) || 0),
    };
    const sorted = [...out].sort((a, b) => key[sort](a) - key[sort](b));
    return top ? sorted.slice(0, top) : sorted;
  }, [jobs, top, remote, country, sort]);

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShown = shown.length > 0 && shown.every((j) => sel.has(j.id));
  const selectAll = () => setSel((s) => { const n = new Set(s); shown.forEach((j) => allShown ? n.delete(j.id) : n.add(j.id)); return n; });
  const n = sel.size;
  const [analysing, setAnalysing] = useState(false);
  const analyse = async () => { setAnalysing(true); await act(() => api.select([...sel].slice(0, 15))); setAnalysing(false); };
  const counts = useMemo(() => jobs.reduce<Record<string, number>>((m, j) => ({ ...m, [j.band]: (m[j.band] ?? 0) + 1 }), {}), [jobs]);

  if (!state) return null;
  if (!jobs.length) {
    return (
      <div className="stack-lg">
        <StageHead eyebrow="Step 2 · Jobs" title="No matches yet" lead="Pip didn't find listings for this brief. Try a wider radius, more countries, or Remote OK." art={<JobsArt />} />
        <Button onClick={() => act(() => api.stage("brief"))}>Edit my brief</Button>
      </div>
    );
  }
  return (
    <div className="stack-lg">
      <StageHead eyebrow="Step 2 · Jobs" title={<>{jobs.length} jobs, scored for you</>}
        lead={<>Pick the ones worth your time. {counts["Strong apply"] ? `${counts["Strong apply"]} are a strong match. ` : ""}Percentages are Pip&apos;s estimate of an interview callback, not a promise.</>}
        art={<JobsArt />} />
      <div className="toolbar" role="toolbar" aria-label="Filter and sort jobs">
        <div className="top-n">
          <label htmlFor="top-n" className="small">Show top</label>
          <NumberField id="top-n" label="Show top how many jobs (empty shows all)" value={top} onChange={(v) => setTop(v && v > 0 ? v : null)} min={1} max={jobs.length} placeholder="All" />
        </div>
        <Segmented label="Remote" value={remote} onChange={setRemote} options={[{ value: "any", label: "Any" }, { value: "remote", label: "Remote" }, { value: "onsite", label: "On-site" }]} />
        {countries.length > 1 && (
          <div className="tb-select"><Select compact label="Country" value={country} onChange={setCountry}
            options={[{ value: "all", label: "All countries" }, ...countries.map((c) => ({ value: c, label: c }))]} /></div>
        )}
        <div className="tb-select"><Select<Sort> compact label="Sort by" value={sort} onChange={setSort}
          options={[{ value: "chance", label: "Best chance" }, { value: "fit", label: "Best skill fit" }, { value: "distance", label: "Nearest" }, { value: "newest", label: "Newest" }]} /></div>
        <Button size="sm" variant="ghost" onClick={selectAll} style={{ marginLeft: "auto" }}>{allShown ? "Clear selection" : `Select all ${shown.length}`}</Button>
      </div>
      <motion.div className="jobs" layout>
        <AnimatePresence mode="popLayout">
          {shown.map((j, i) => <Card key={j.id} job={j} on={sel.has(j.id)} toggle={() => toggle(j.id)} i={i} />)}
        </AnimatePresence>
      </motion.div>
      {!shown.length && <p className="sub">No jobs match these filters.</p>}
      <AnimatePresence>
        {n > 0 && (
          <motion.div className="footer-bar" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={spring} role="region" aria-label="Selection">
            <span className="small" aria-live="polite"><b className="num" style={{ color: "var(--ink)" }}>{n}</b> selected{n > 15 ? " (Pip analyses up to 15)" : ""}</span>
            <Button variant="primary" onClick={analyse} disabled={pending}>
              {analysing ? <Working label={`Analysing ${Math.min(n, 15)} job${n === 1 ? "" : "s"}…`} /> : <>Analyse {Math.min(n, 15)} job{n === 1 ? "" : "s"}<Icon name="arrow" /></>}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
