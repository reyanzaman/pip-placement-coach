"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { spring, stagger } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { JobType, Place, Prefs } from "@/lib/types";
import { CvScan } from "../graphics/CvScan";
import { MapRing } from "../graphics/MapRing";
import { PipAvatar } from "../graphics/PipAvatar";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { Switch } from "../ui/Switch";
import { StepList } from "./Search";

const ROLE_PRESETS = ["Software / Backend", "Data analyst", "AI / Machine learning", "Product", "UX / UI design", "Marketing"];
const COUNTRIES = ["Malaysia", "Singapore", "Indonesia", "Thailand", "Vietnam", "Philippines", "China", "Hong Kong", "Taiwan", "Japan", "South Korea", "India",
  "Australia", "New Zealand", "United Kingdom", "Ireland", "Germany", "Netherlands", "France", "Spain", "Italy", "Sweden", "Switzerland", "Poland",
  "United States", "Canada", "United Arab Emirates", "Saudi Arabia", "Qatar", "South Africa", "Brazil", "Mexico", "Brunei", "Pakistan", "Bangladesh", "Sri Lanka", "Nigeria", "Egypt", "Turkey"];

type LocMode = "here" | "city" | "anywhere";

const nextQuarter = () => { const d = new Date(); d.setMonth(d.getMonth() + 3, 1); return d.toISOString().slice(0, 7); };

/** Chips multi-select with a free-text adder (datalist suggestions). */
function MultiPick({ id, label, values, onChange, options, max = 6, placeholder }: { id: string; label: string; values: string[]; onChange: (v: string[]) => void; options: string[]; max?: number; placeholder: string }) {
  const [text, setText] = useState("");
  const add = (v: string) => {
    const t = v.trim();
    if (!t || values.some((x) => x.toLowerCase() === t.toLowerCase()) || values.length >= max) return;
    onChange([...values, t]);
    setText("");
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="chips" aria-live="polite">
        <AnimatePresence initial={false}>
          {values.map((v) => (
            <motion.span key={v} className="chip" aria-pressed="true" layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={spring}>
              {v}
              <button type="button" className="x" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}><Icon name="x" size={14} /></button>
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
      {values.length < max && (
        <input id={id} className="input" list={`${id}-list`} value={text} placeholder={placeholder}
          onChange={(e) => { const v = e.target.value; if (options.includes(v)) add(v); else setText(v); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(text); } }} onBlur={() => add(text)} />
      )}
      <datalist id={`${id}-list`}>{options.filter((o) => !values.includes(o)).map((o) => <option key={o} value={o} />)}</datalist>
    </div>
  );
}

function FileRow({ label, hint, file, accept, onFile }: { label: string; hint: string; file: File | null; accept: string; onFile: (f: File | null) => void }) {
  return (
    <label className="file-row">
      <Icon name={file ? "check" : "file"} />
      <span><b style={{ fontWeight: 600 }}>{label}</b><span className="hint" style={{ display: "block" }}>{hint}</span></span>
      <span className="fname">{file?.name ?? "Choose PDF"}</span>
      <input type="file" accept={accept} aria-label={label} onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
    </label>
  );
}

export function Brief() {
  const { state, act, pending } = usePip();
  const p = state?.profile;
  const [phase, setPhase] = useState<"form" | "check">(p && p.skills.length ? "check" : "form");

  const [cv, setCv] = useState<File | null>(null);
  const [linkedin, setLinkedin] = useState<File | null>(null);
  const [extra, setExtra] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [github, setGithub] = useState(p?.links?.github ?? "");
  const [portfolio, setPortfolio] = useState(p?.links?.portfolio ?? "");
  const [typedSkills, setTypedSkills] = useState("");
  const [roles, setRoles] = useState<string[]>(p?.roles ?? []);
  const [roleText, setRoleText] = useState("");
  const [jobType, setJobType] = useState<JobType>(p?.job_type ?? "internship");
  const [mode, setMode] = useState<LocMode>(p?.anywhere ? "anywhere" : p?.location?.label ? "city" : "city");
  const [city, setCity] = useState(p?.location?.label ?? "");
  const [here, setHere] = useState<Place | null>(null);
  const [geoMsg, setGeoMsg] = useState("");
  const [radius, setRadius] = useState(p?.radius_km ?? 40);
  const [countries, setCountries] = useState<string[]>(p?.countries ?? ["Malaysia"]);
  const [rights, setRights] = useState<string[]>(p?.work_rights ?? ["Malaysia"]);
  const [sponsor, setSponsor] = useState(false);
  const [remote, setRemote] = useState(p?.remote_ok ?? true);
  const [start, setStart] = useState(p?.start_date && /^\d{4}-\d{2}$/.test(p.start_date) ? p.start_date : nextQuarter());
  const [months, setMonths] = useState<number | "">(p?.months_experience ?? "");
  const [salary, setSalary] = useState<number | "">(p?.salary_min || "");
  const [scanning, setScanning] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [removed, setRemoved] = useState<Set<string>>(new Set());

  useEffect(() => { if (p?.skills.length && state?.stage === "brief" && !scanning) setPhase("check"); }, [p?.skills.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleRole = (r: string) => setRoles((rs) => rs.includes(r) ? rs.filter((x) => x !== r) : rs.length >= 4 ? rs : [...rs, r]);
  const addRole = () => { const t = roleText.trim(); if (t && !roles.includes(t) && roles.length < 4) setRoles([...roles, t]); setRoleText(""); };

  const locate = () => {
    if (!navigator.geolocation) { setGeoMsg("Your browser can't share a location. Type a city instead."); return; }
    setGeoMsg("Asking your browser…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = +pos.coords.latitude.toFixed(4), lon = +pos.coords.longitude.toFixed(4);
        setHere({ label: `My location (${lat.toFixed(2)}, ${lon.toFixed(2)})`, lat, lon });
        setGeoMsg("");
      },
      (e) => setGeoMsg(e.code === 1 ? "Location permission was denied. Type a city instead." : "Couldn't get your location. Type a city instead."),
      { enableHighAccuracy: false, timeout: 10000 },
    );
  };

  const sample = async () => {
    const f = await act(() => api.demoCv(), { quiet: true });
    if (f) setCv(f);
    setRoles(["Data analyst"]); setJobType("internship"); setMode("city"); setCity("Sepang, Malaysia"); setRadius(40);
    setCountries(["Malaysia"]); setRights(["Malaysia"]); setSponsor(false); setRemote(true); setMonths(6); setSalary("");
    setGithub(""); setPortfolio(""); setTypedSkills("");
    setFormErr("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr("");
    const location: Place | null = mode === "here" ? here : mode === "city" ? { label: city.trim() } : null;
    if (mode === "here" && !here) { setFormErr("Tap “Use my current location” first, or type a city."); return; }
    if (mode === "city" && !city.trim()) { setFormErr("Type a city, or choose Anywhere."); return; }
    if (!cv && !linkedin && !extra && !typedSkills.trim() && !github.trim()) { setFormErr("Add a CV (or type a few skills) so Pip knows what you can do."); return; }
    const prefs: Partial<Prefs> = {
      location, anywhere: mode === "anywhere", radius_km: radius, remote_ok: remote, countries, work_rights: rights,
      needs_sponsorship: sponsor, roles, job_type: jobType, salary_min: salary === "" ? 0 : salary, start_date: start,
      months_experience: months, has_degree: true, links: { github: github.trim(), portfolio: portfolio.trim() },
    };
    setScanning(true);
    const r = await act(() => api.brief(prefs, { cv, linkedin, extra }, github.trim(), portfolio.trim(), typedSkills));
    setScanning(false);
    if (r) { setRemoved(new Set()); setPhase("check"); window.scrollTo({ top: 0, behavior: "smooth" }); }
  };

  const search = () => act(() => api.search([...removed]));
  const kept = useMemo(() => (p?.skills ?? []).filter((s) => !removed.has(s.key)), [p?.skills, removed]);

  if (phase === "check" && p) {
    const briefSteps = state?.steps ?? [];
    return (
      <div className="stack-lg">
        <header className="stage-head">
          <div className="stack" style={{ gap: 12 }}>
            <span className="eyebrow">Step 1 · Skill check</span>
            <h1 className="display">Is this you?</h1>
            <p className="lead">Pip found these skills{p.name ? ` for ${p.name}` : ""}. Hover a skill to see the evidence. Tap × on anything that isn&apos;t right; Pip only uses skills you can back up.</p>
          </div>
          <div className="art" aria-hidden style={{ display: "grid", placeItems: "center" }}><CvScan done size={110} /></div>
        </header>
        {briefSteps.length > 0 && <StepList steps={briefSteps} />}
        <section className="card pad-lg" aria-labelledby="sk-h">
          <div className="row spread" style={{ marginBottom: 16 }}>
            <h2 id="sk-h" className="h4">{kept.length} skills found</h2>
            {removed.size > 0 && <Button size="sm" variant="ghost" onClick={() => setRemoved(new Set())}>Undo removals ({removed.size})</Button>}
          </div>
          <ul className="chips" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {p.skills.map((s, i) => {
              const off = removed.has(s.key);
              return (
                <motion.li key={s.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: off ? 0.45 : 1, y: 0 }} transition={stagger(i, 0.025)} className="tip-host">
                  <span className="chip" aria-pressed={!off} style={off ? { textDecoration: "line-through" } : undefined} tabIndex={0} aria-describedby={`ev-${s.key}`}>
                    {s.skill}
                    <button type="button" className="x" aria-label={off ? `Keep ${s.skill}` : `Remove ${s.skill}`}
                      onClick={() => setRemoved((r) => { const n = new Set(r); if (n.has(s.key)) n.delete(s.key); else n.add(s.key); return n; })}>
                      <Icon name={off ? "plus" : "x"} size={14} />
                    </button>
                  </span>
                  <span role="tooltip" id={`ev-${s.key}`} className="tip">{s.evidence || "No evidence recorded"}</span>
                </motion.li>
              );
            })}
          </ul>
          <hr className="divider" />
          <div className="row small">
            <span><b>Looking for:</b> {(p.roles ?? []).join(", ") || "Pip will pick"}</span>
            <span>·</span>
            <span>{p.anywhere ? "Anywhere" : `${p.location?.label ?? ""} within ${p.radius_km ?? 50} km`}</span>
            {p.remote_ok && <><span>·</span><span>Remote OK</span></>}
          </div>
        </section>
        <div className="row">
          <Button variant="go" size="lg" onClick={search} disabled={pending || kept.length === 0}><Icon name="check" />Looks right, search</Button>
          <Button size="lg" onClick={() => setPhase("form")}>Edit brief</Button>
        </div>
        <style>{tipCss}</style>
      </div>
    );
  }

  return (
    <form className="stack-lg" onSubmit={submit} noValidate>
      <header className="stage-head">
        <div className="stack" style={{ gap: 12 }}>
          <span className="eyebrow">Step 1 · Your brief</span>
          <h1 className="display">Hi, I&apos;m Pip.</h1>
          <p className="lead">Tell me who you are and where you want to work. I&apos;ll find live jobs, show your real chances, and help you close the gaps. You press submit, always.</p>
          <div className="row"><Button variant="primary" onClick={sample}><Icon name="sparkle" />Try with a sample student</Button><span className="tiny">Aina is fictional: no real personal data.</span></div>
        </div>
        <div className="art" style={{ display: "grid", placeItems: "center" }}><PipAvatar mood={scanning ? "thinking" : "idle"} size={140} /></div>
      </header>

      <section className="card pad-lg stack" aria-labelledby="docs-h">
        <h2 id="docs-h" className="section-label">Your documents</h2>
        <label className={`drop ${over ? "over" : ""} ${cv ? "has" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) setCv(f); }}>
          <CvScan scanning={scanning} done={!!cv && !scanning && !!p?.skills.length} size={92} />
          <span className="stack" style={{ gap: 4 }}>
            <span className="h4">{cv ? cv.name : "Drop your CV here"}</span>
            <span className="small">{scanning ? "Reading it now…" : cv ? "Ready to read. Tap to swap it." : "PDF, Word, or a phone photo of a printed CV"}</span>
          </span>
          <input type="file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp" aria-label="CV file" onChange={(e) => setCv(e.target.files?.[0] ?? null)} />
        </label>
        <div className="grid-2">
          <FileRow label="LinkedIn profile" hint="More → Save to PDF on your profile" file={linkedin} accept=".pdf" onFile={setLinkedin} />
          <FileRow label="Other profile" hint="Transcript, portfolio PDF…" file={extra} accept=".pdf" onFile={setExtra} />
        </div>
        <div className="grid-2">
          <div className="field"><label htmlFor="gh">GitHub <span className="opt">username or repo link</span></label>
            <input id="gh" className="input" value={github} onChange={(e) => setGithub(e.target.value)} placeholder="aina-dev or https://github.com/you/repo" autoComplete="off" /></div>
          <div className="field"><label htmlFor="pf">Portfolio <span className="opt">optional</span></label>
            <input id="pf" className="input" type="url" value={portfolio} onChange={(e) => setPortfolio(e.target.value)} placeholder="https://you.dev" /></div>
        </div>
        <div className="field"><label htmlFor="sk">No CV? Type your skills <span className="opt">comma separated</span></label>
          <input id="sk" className="input" value={typedSkills} onChange={(e) => setTypedSkills(e.target.value)} placeholder="Python, SQL, Excel, Figma" /></div>
      </section>

      <section className="card pad-lg stack" aria-labelledby="role-h">
        <h2 id="role-h" className="section-label">What you&apos;re looking for</h2>
        <div className="field">
          <span className="label" id="roles-l">Roles <span className="opt">up to 4, or leave empty and Pip picks</span></span>
          <div className="chips" role="group" aria-labelledby="roles-l">
            {[...ROLE_PRESETS, ...roles.filter((r) => !ROLE_PRESETS.includes(r))].map((r) => (
              <motion.button type="button" key={r} className="chip" aria-pressed={roles.includes(r)} onClick={() => toggleRole(r)} whileTap={{ scale: 0.97 }}>
                {roles.includes(r) && <Icon name="check" size={14} />}{r}
              </motion.button>
            ))}
          </div>
          <div className="row tight">
            <input className="input" style={{ flex: 1, minWidth: 180 }} aria-label="Add your own role" value={roleText} onChange={(e) => setRoleText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRole(); } }} placeholder="Or type your own, e.g. Business analyst" disabled={roles.length >= 4} />
            <Button onClick={addRole} disabled={!roleText.trim() || roles.length >= 4}>Add</Button>
          </div>
        </div>
        <div className="field">
          <span className="label">Job type</span>
          <Segmented label="Job type" value={jobType} onChange={setJobType}
            options={[{ value: "internship", label: "Internship" }, { value: "full-time", label: "Full-time" }, { value: "part-time", label: "Part-time" }, { value: "any", label: "Any" }]} />
        </div>
        <div className="grid-3">
          <div className="field"><label htmlFor="st">Start date</label><input id="st" className="input" type="month" value={start} onChange={(e) => setStart(e.target.value)} /></div>
          <div className="field"><label htmlFor="mo">Months of experience</label><input id="mo" className="input" type="number" min={0} max={600} inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value === "" ? "" : Math.max(0, +e.target.value))} placeholder="0" /></div>
          <div className="field"><label htmlFor="sal">Salary floor <span className="opt">per month, local currency</span></label><input id="sal" className="input" type="number" min={0} inputMode="numeric" value={salary} onChange={(e) => setSalary(e.target.value === "" ? "" : Math.max(0, +e.target.value))} placeholder="Any" /></div>
        </div>
      </section>

      <section className="card pad-lg" aria-labelledby="loc-h">
        <h2 id="loc-h" className="section-label">Where</h2>
        <div className="grid-2" style={{ alignItems: "start", gap: 32 }}>
          <div className="stack">
            <Segmented label="Location" value={mode} onChange={setMode}
              options={[{ value: "here", label: "Current location" }, { value: "city", label: "A city" }, { value: "anywhere", label: "Anywhere" }]} />
            {mode === "here" && (
              <div className="stack" style={{ gap: 8 }}>
                <Button onClick={locate}><Icon name="locate" />{here ? "Update my location" : "Use my current location"}</Button>
                <span className="small" aria-live="polite">{geoMsg || here?.label || "Your browser will ask first. Coordinates go only to Pip's server."}</span>
              </div>
            )}
            {mode === "city" && (
              <div className="field"><label htmlFor="city">City or campus</label>
                <input id="city" className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Sepang, Malaysia" autoComplete="address-level2" /></div>
            )}
            {mode !== "anywhere" && (
              <div className="field">
                <label htmlFor="rad">Radius: <span className="num">{radius} km</span></label>
                <input id="rad" type="range" min={5} max={500} step={5} value={radius} onChange={(e) => setRadius(+e.target.value)} aria-valuetext={`${radius} kilometres`} />
              </div>
            )}
            <Switch checked={remote} onChange={setRemote} label="Remote jobs are OK" />
          </div>
          <div style={{ display: "grid", placeItems: "center" }}><div style={{ width: "100%", maxWidth: 240 }}><MapRing km={radius} anywhere={mode === "anywhere"} /></div></div>
        </div>
        <hr className="divider" />
        <div className="grid-2">
          <MultiPick id="countries" label="Countries to search" values={countries} onChange={setCountries} options={COUNTRIES} placeholder="Add a country" />
          <div className="stack" style={{ gap: 8 }}>
            <MultiPick id="rights" label="I have the right to work in" values={rights} onChange={setRights} options={COUNTRIES} placeholder="Add a country" />
            <Switch checked={sponsor} onChange={setSponsor} label="I need visa sponsorship elsewhere" />
          </div>
        </div>
      </section>

      <div className="row">
        <Button type="submit" variant="primary" size="lg" disabled={scanning}>
          {scanning ? <><span className="spin" aria-hidden />Reading your brief…</> : <>Read my brief<Icon name="arrow" /></>}
        </Button>
        {formErr && <span className="err" role="alert">{formErr}</span>}
      </div>
      <p className="tiny">Pip reads your files to find skills. Your data stays in this demo session and is never used to train AI.</p>
    </form>
  );
}

const tipCss = `
.tip-host{position:relative}
.tip{position:absolute;left:0;bottom:calc(100% + 8px);z-index:20;width:max-content;max-width:280px;padding:8px 12px;border-radius:10px;background:var(--ink);color:var(--bg);font-size:12px;line-height:1.4;box-shadow:var(--shadow-2);opacity:0;pointer-events:none;transform:translateY(4px);transition:opacity .15s,transform .15s}
.tip-host:hover .tip,.tip-host:focus-within .tip{opacity:1;transform:none}
`;
