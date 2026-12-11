"use client";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { spring, stagger } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { Band, JobCard } from "@/lib/types";
import { FitRing } from "../graphics/FitRing";
import { JobsArt } from "../graphics/StageArt";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { StageHead } from "../ui/StageHead";

type BandF = "all" | Band;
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
      <label className="check cb" onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={on} onChange={toggle} aria-label={`Select ${job.title} at ${job.company}`} />
      </label>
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
  const [band, setBand] = useState<BandF>("all");
  const [remote, setRemote] = useState<"any" | "remote" | "onsite">("any");
  const [country, setCountry] = useState("all");
  const [sort, setSort] = useState<Sort>("chance");

  const countries = useMemo(() => [...new Set(jobs.map((j) => j.country).filter(Boolean))].sort(), [jobs]);
  const shown = useMemo(() => {
    const out = jobs.filter((j) => (band === "all" || j.band === band) && (remote === "any" || (remote === "remote") === j.remote) && (country === "all" || j.country === country));
    const key: Record<Sort, (j: JobCard) => number> = {
      chance: (j) => -j.chance, fit: (j) => -j.fit, distance: (j) => j.remote ? 1e6 : j.distance_km ?? 1e5, newest: (j) => -(Date.parse(j.posted) || 0),
    };
    return [...out].sort((a, b) => key[sort](a) - key[sort](b));
  }, [jobs, band, remote, country, sort]);

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShown = shown.length > 0 && shown.every((j) => sel.has(j.id));
  const selectAll = () => setSel((s) => { const n = new Set(s); shown.forEach((j) => allShown ? n.delete(j.id) : n.add(j.id)); return n; });
  const n = sel.size;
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
        <Segmented<BandF> label="Band" value={band} onChange={setBand}
          options={[{ value: "all", label: "All" }, ...(["Strong apply", "Apply", "Maybe", "Skip"] as Band[]).filter((b) => counts[b]).map((b) => ({ value: b, label: `${b} ${counts[b]}` }))]} />
        <Segmented label="Remote" value={remote} onChange={setRemote} options={[{ value: "any", label: "Any" }, { value: "remote", label: "Remote" }, { value: "onsite", label: "On-site" }]} />
        {countries.length > 1 && (
          <select className="select" style={{ width: "auto" }} aria-label="Country" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="all">All countries</option>{countries.map((c) => <option key={c}>{c}</option>)}
          </select>
        )}
        <select className="select" style={{ width: "auto" }} aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="chance">Best chance</option><option value="fit">Best skill fit</option><option value="distance">Nearest</option><option value="newest">Newest</option>
        </select>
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
            <Button variant="primary" onClick={() => act(() => api.select([...sel].slice(0, 15)))} disabled={pending}>
              {pending ? <span className="spin" aria-hidden /> : null}Analyse {Math.min(n, 15)} job{n === 1 ? "" : "s"}<Icon name="arrow" />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
