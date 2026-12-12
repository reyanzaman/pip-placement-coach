"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { api, asState } from "@/lib/api";
import { stagger } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { Project, UnlockProject } from "@/lib/types";
import { BuildBlocks, PublishTick } from "../graphics/PublishTick";
import { UnlockMeter } from "../graphics/UnlockMeter";
import { Button } from "../ui/Button";
import { ComingOnline } from "../ui/ComingOnline";
import { useCycle, Working } from "../ui/Controls";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { StageHead } from "../ui/StageHead";
import { Switch } from "../ui/Switch";

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "pip-project";

function PublishSheet({ p, open, onClose, onDone }: { p: Project; open: boolean; onClose: () => void; onDone: () => void }) {
  const { act, notReady } = usePip();
  const [token, setToken] = useState("");
  const [repo, setRepo] = useState(slug(p.title));
  const [priv, setPriv] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const label = useCycle(["Checking your GitHub token…", `Creating ${repo}…`, "Committing the README and starter code…",
    "Adding the showcase page…", "Switching on GitHub Pages…", "Adding the project to your CV…"], busy, 2600);
  const close = () => { setToken(""); setErr(""); onClose(); }; // never keep the token around
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim() || !repo.trim()) return;
    setBusy(true); setErr("");
    const r = await act(() => api.publish(p.id, token.trim(), repo.trim(), priv), { onError: (m) => setErr(m) });
    setBusy(false);
    if (r && asState(r)) { close(); onDone(); }
  };
  return (
    <Sheet open={open} onClose={close} title="Publish to GitHub">
      {notReady.has("/api/v2/projects/publish") ? <ComingOnline what="GitHub publishing" /> : (
        <form className="stack" onSubmit={submit}>
          <p className="small">Pip creates <b>{repo || "your repo"}</b> ({priv ? "private" : "public"}) with a README, starter code and a GitHub Pages demo, then adds it to your profile as evidence.</p>
          <div className="field">
            <label htmlFor="tok">GitHub token <span className="opt">fine-grained, “Contents” and “Pages” write</span></label>
            <input id="tok" className="input" type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} required aria-describedby="tok-note" />
            <span id="tok-note" className="hint"><Icon name="lock" size={12} /> Your token is sent only to GitHub through Pip&apos;s server for this one request. It is not stored.</span>
          </div>
          <div className="field"><label htmlFor="repo">Repository name</label><input id="repo" className="input" value={repo} onChange={(e) => setRepo(slug(e.target.value))} required /></div>
          <Switch checked={priv} onChange={setPriv} label="Private repository" hint="GitHub Pages on private repos needs a paid plan" />
          {err && <p className="small" role="alert" style={{ color: "var(--amber-ink)" }}><Icon name="alert" size={14} /> {err}</p>}
          <div className="row">{busy ? <Working label={label} /> : <><Button type="submit" variant="primary" disabled={!token}><Icon name="github" />{err ? "Try again" : "Create repo"}</Button><Button onClick={close}>Cancel</Button></>}</div>
        </form>
      )}
    </Sheet>
  );
}

function DoneSheet({ p, open, onClose }: { p: Project; open: boolean; onClose: () => void }) {
  const { act, notReady } = usePip();
  const [url, setUrl] = useState(p.repo_url);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const label = useCycle(["Opening your repo…", `Looking for ${p.skills.slice(0, 2).join(" and ")}…`, "Reading the README and code…", "Rescoring your jobs…"], busy, 2400);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await act(() => api.projectDone(p.id, url.trim()), { onError: (m) => setErr(m) });
    setBusy(false);
    if (r) onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Check my repo">
      {notReady.has("/api/v2/projects/done") ? <ComingOnline what="Repo review" /> : (
        <form className="stack" onSubmit={submit}>
          <p className="small">Pip reads your public repo, checks it covers {p.skills.join(", ")}, and rescores your jobs.</p>
          <div className="field"><label htmlFor="rurl">Repository URL</label><input id="rurl" className="input" type="url" placeholder="https://github.com/you/project" value={url} onChange={(e) => setUrl(e.target.value)} required /></div>
          {err && <p className="small" role="alert" style={{ color: "var(--amber-ink)" }}><Icon name="alert" size={14} /> {err}</p>}
          <div className="row">{busy ? <Working label={label} /> : <><Button type="submit" variant="primary" disabled={!/^https?:\/\/github\.com\//.test(url.trim())}>{err ? "Try again" : "Review it"}</Button><Button onClick={onClose}>Cancel</Button></>}</div>
        </form>
      )}
    </Sheet>
  );
}

function ProjectCard({ p, i }: { p: UnlockProject; i: number }) {
  const { state, act } = usePip();
  const [sheet, setSheet] = useState<"pub" | "done" | null>(null);
  const [rewriting, setRewriting] = useState(false);
  const [err, setErr] = useState("");
  const writing = !p.brief && !p.steps.length && (rewriting || !!state?.busy) && !err;
  const label = useCycle(["Picking a public dataset or API…", "Planning evening-sized steps…", "Checking it proves the right skills…", "Writing your CV line…"], writing, 2600);
  const rewrite = async () => {
    setRewriting(true); setErr("");
    await act(() => api.projectBrief(p.id), { onError: (m) => setErr(m) });
    setRewriting(false);
  };
  const problem = err || (!writing ? p.error : "");
  const [cheer, setCheer] = useState(false);
  const published = p.status === "published" || p.status === "done";
  return (
    <motion.article className="card pad-lg stack" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={stagger(i, 0.08)} style={{ position: "relative", overflow: "hidden" }}>
      <div className="row spread">
        <BuildBlocks status={p.status} />
        <span className={`pill ${published ? "have" : p.status === "building" ? "brand" : "neutral"}`}>{p.status === "todo" ? "To build" : p.status}</span>
      </div>
      <h3 className="h3">{p.title}</h3>
      {p.kind === "showcase" && <p className="small"><span className="pill brand">Stretch project</span> You have no gaps for these jobs, so this one shows your skills at a level most CVs don&apos;t.</p>}
      <div className="chips" style={{ gap: 4 }}>{p.skills.map((s) => <span key={s} className={`pill ${p.gap_skills?.includes(s) ? "miss" : "neutral"}`}>{s}</span>)}</div>
      {p.unlock && <UnlockMeter u={p.unlock} done={published} />}
      {p.brief && <p className="sub" style={{ fontSize: "var(--t-15)" }}>{p.brief}</p>}
      {p.steps.length > 0 && (
        <ol className="stack" style={{ gap: 8, margin: 0, paddingLeft: 20 }}>
          {p.steps.map((s) => <li key={s.title}><b style={{ fontWeight: 600 }}>{s.title}</b>{s.detail && <span className="small" style={{ display: "block" }}>{s.detail}</span>}</li>)}
        </ol>
      )}
      {p.note && <p className="small" role="note" style={{ color: "var(--amber-ink)" }}><Icon name="alert" size={14} className="inline" /> {p.note}</p>}
      {writing && <Working label={label} />}
      {!p.brief && !p.steps.length && !writing && (
        <div className="row" role={problem ? "alert" : undefined}>
          {problem && <span className="small" style={{ color: "var(--amber-ink)" }}><Icon name="alert" size={14} /> {problem}</span>}
          <Button size="sm" onClick={rewrite}>{problem ? "Try again" : "Write the brief"}</Button>
        </div>
      )}
      {p.cv_line && <p className="small" style={{ padding: 12, borderRadius: 12, background: "var(--panel-2)", border: "1px solid var(--line)" }}><b>CV line:</b> {p.cv_line}</p>}
      <div className="row">
        {p.repo_url && <a className="btn" href={p.repo_url} target="_blank" rel="noreferrer"><Icon name="github" />Repo</a>}
        {p.pages_url && <a className="btn" href={p.pages_url} target="_blank" rel="noreferrer"><Icon name="ext" />Live demo</a>}
        {!published && <Button variant="primary" onClick={() => setSheet("pub")}><Icon name="github" />Publish to GitHub</Button>}
        {!published && <Button onClick={() => setSheet("done")}>I built it — check my repo</Button>}
      </div>
      <AnimatePresence>
        {cheer && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onAnimationComplete={() => setTimeout(() => setCheer(false), 1600)}
            style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "var(--material-strong)" }} role="status" aria-label="Published to GitHub">
            <div style={{ display: "grid", justifyItems: "center", gap: 8 }}><PublishTick /><b className="h4">Published</b></div>
          </motion.div>
        )}
      </AnimatePresence>
      <PublishSheet p={p} open={sheet === "pub"} onClose={() => setSheet(null)} onDone={() => setCheer(true)} />
      <DoneSheet p={p} open={sheet === "done"} onClose={() => setSheet(null)} />
    </motion.article>
  );
}

export function Projects() {
  const { state, go, act } = usePip();
  // Entering the stage asks the server to fill in empty project briefs (in the background; the store polls while busy).
  useEffect(() => { void act(() => api.projects(), { quiet: true }); }, [act]);
  if (!state) return null;
  return (
    <div className="stack-lg">
      <StageHead eyebrow="Step 5 · Projects" title="Prove it with a project"
        lead="One small, real project covers your biggest gaps. Pip counts, in code, how many of the listings it found each project opens up. Publish it to GitHub and Pip counts those skills as proven." art={<div style={{ display: "grid", placeItems: "center", height: "100%" }}><PublishTick size={130} /></div>} />
      {state.projects.length ? (
        <div className="grid-2">{state.projects.map((p, i) => <ProjectCard key={p.id} p={p} i={i} />)}</div>
      ) : (
        <div className="soon"><p className="h4">No project yet</p><p className="small">Choose your jobs and plan on the Analysis step, and Pip will suggest a portfolio project for them.</p>
          <Button onClick={() => go("analysis")}>Go to Analysis</Button></div>
      )}
      <div className="row"><Button variant="primary" size="lg" onClick={() => go("cv")}>Next: your CV<Icon name="arrow" /></Button></div>
    </div>
  );
}
