"use client";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { api, fileUrl } from "@/lib/api";
import { spring } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { Application, AppStatus } from "@/lib/types";
import { StepLoader, useCycle, Working, type LoadStep } from "../ui/Controls";
import { LanesArt } from "../graphics/StageArt";
import { Button } from "../ui/Button";
import { ComingOnline } from "../ui/ComingOnline";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { StageHead } from "../ui/StageHead";
import { Logo } from "./Jobs";

const LANES: { title: string; statuses: AppStatus[] }[] = [
  { title: "Draft", statuses: ["draft", "failed"] },
  { title: "Filling", statuses: ["filling"] },
  { title: "Awaiting your approval", statuses: ["awaiting_approval"] },
  { title: "Submitted / Manual", statuses: ["submitted", "manual", "interview", "offer", "rejected"] },
];

const copy = (t: string) => navigator.clipboard?.writeText(t);

const FILL = [["launch", "Starting a private browser"], ["open", "Opening the listing"], ["find", "Finding the application form"],
  ["fill", "Filling in your details and CV"], ["approval", "Waiting for your approval"]] as const;
/** Auto-fill's real phases as a checklist; the last log line says what happened in the current one. */
function fillSteps(app: Application): LoadStep[] {
  const at = app.status === "awaiting_approval" ? 4 : Math.max(0, FILL.findIndex(([k]) => k === app.phase));
  return FILL.map(([, label], i) => ({ label, state: i < at ? "done" : i === at ? "doing" : "todo",
    detail: i === at ? (app.status === "awaiting_approval" ? "Nothing is sent until you press Approve" : app.log?.[app.log.length - 1]) : undefined }));
}

function Detail({ id, app }: { id: string; app: Application }) {
  const { act, notReady, state } = usePip();
  const [err, setErr] = useState("");
  const drafting = (app.status === "draft" && !app.cover_letter && !!state?.busy);
  const draftLabel = useCycle([`Tailoring your CV to ${app.job.company}…`, "Writing the cover letter…", "Checking every claim against your CV…",
    "Answering the usual application questions…", "Rendering the PDF and DOCX…"], drafting, 3000);
  const [letter, setLetter] = useState(app.cover_letter);
  const [answers, setAnswers] = useState(app.answers);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { setLetter(app.cover_letter); setAnswers(app.answers); }, [app.cover_letter, app.answers]);
  const job = app.job;
  const shot = app.screens?.[app.screens.length - 1];
  const mailto = app.email?.to
    ? `mailto:${encodeURIComponent(app.email.to)}?subject=${encodeURIComponent(app.email.subject)}&body=${encodeURIComponent(app.email.body || letter)}`
    : app.email?.mailto;
  const manual = async () => {
    await act(() => api.applyStatus(id, "manual"));
    if (job.url) window.open(job.url, "_blank", "noopener");
  };
  return (
    <motion.section key={id} className="card pad-lg stack" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring} aria-labelledby="ad-h">
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <Logo job={job} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="ad-h" className="h4">{job.title}</h2>
          <div className="small">{job.company} · {job.location}</div>
        </div>
        <span className="pill brand">{app.status.replace("_", " ")}</span>
      </div>
      {(err || app.error) && app.status !== "filling" && (
        <p className="small" role="alert" style={{ color: "var(--amber-ink)", margin: 0 }}><Icon name="alert" size={14} /> {err || app.error}</p>
      )}
      {drafting && <Working label={draftLabel} />}
      {(app.status === "filling" || app.status === "awaiting_approval") && <StepLoader title={`Auto-filling ${app.job.company}`} steps={fillSteps(app)} />}

      {app.status === "awaiting_approval" && (
        <motion.div initial={{ scale: 0.98, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="stack" style={{ padding: 16, borderRadius: 16, background: "var(--mint-soft)" }}>
          <b>Pip filled the form and stopped before submitting.</b>
          <span className="small">Check the screenshot below. Nothing is sent until you press the button.</span>
          <div className="row">
            <Button variant="go" size="lg" onClick={() => setConfirm(true)}><Icon name="check" />Approve &amp; submit</Button>
            <Button size="lg" onClick={manual}>I&apos;ll submit myself</Button>
          </div>
        </motion.div>
      )}

      {(shot || app.status === "filling") && (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row spread"><b className="small" style={{ color: "var(--ink)" }}>Live view</b>{app.status === "filling" && <span className="small row tight"><span className="spin" aria-hidden />Filling…</span>}</div>
          {shot ? (
            <AnimatePresence mode="popLayout">
              <motion.img key={shot} className="shot" src={fileUrl(shot)} alt={`Screenshot of the ${job.company} application form`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            </AnimatePresence>
          ) : <div className="shot" style={{ display: "grid", placeItems: "center" }}><span className="spin" /></div>}
          {app.log?.length > 0 && <ol className="log" aria-live="polite">{app.log.map((l, i) => <li key={i}>{l}</li>)}</ol>}
        </div>
      )}

      <div className="field">
        <div className="row spread"><label htmlFor="cl">Cover letter</label><Button size="sm" variant="ghost" onClick={() => copy(letter)}>Copy</Button></div>
        <textarea id="cl" className="textarea" style={{ minHeight: 220 }} value={letter} onChange={(e) => setLetter(e.target.value)} />
      </div>
      {answers.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <span className="label">Answers for the form</span>
          {answers.map((a, i) => (
            <div key={i} className="field">
              <div className="row spread"><label htmlFor={`an-${i}`} style={{ fontWeight: 500 }}>{a.field}</label><Button size="sm" variant="ghost" onClick={() => copy(answers[i].value)}>Copy</Button></div>
              <textarea id={`an-${i}`} className="textarea" style={{ minHeight: 72 }} value={a.value} onChange={(e) => setAnswers((x) => x.map((y, j) => (j === i ? { ...y, value: e.target.value } : y)))} />
            </div>
          ))}
        </div>
      )}
      <div className="row">
        {app.files?.pdf && <a className="btn" href={fileUrl(app.files.pdf)} download><Icon name="file" />CV PDF</a>}
        {app.files?.docx && <a className="btn" href={fileUrl(app.files.docx)} download><Icon name="file" />CV DOCX</a>}
        {letter && <a className="btn" href={`data:text/plain;charset=utf-8,${encodeURIComponent(letter)}`} download={`Cover letter - ${job.company}.txt`}><Icon name="file" />Letter .txt</a>}
        {mailto && <a className="btn" href={mailto}><Icon name="mail" />Email draft</a>}
        {job.url && <a className="btn" href={job.url} target="_blank" rel="noreferrer"><Icon name="ext" />Listing</a>}
      </div>
      {(app.status === "draft" || app.status === "failed") && !drafting && (
        <div className="row" style={{ borderTop: "1px solid var(--line)", paddingTop: 16 }}>
          {!app.cover_letter ? (
            <Button variant="primary" onClick={async () => { setErr(""); await act(() => api.applyPrepare([id]), { onError: setErr }); }}><Icon name="sparkle" />Draft again</Button>
          ) : notReady.has("/api/v2/apply/fill") ? <span className="small">Auto-fill is coming online.</span> : job.url && (
            <Button variant="primary" onClick={async () => { setErr(""); await act(() => api.applyFill(id), { onError: (m) => setErr(`Auto-fill didn't start. ${m}`) }); }}>
              <Icon name="sparkle" />{app.status === "failed" ? "Try auto-fill again" : "Auto-fill on the site"}</Button>
          )}
          <Button onClick={manual}>I&apos;ll submit myself</Button>
          <span className="tiny">Auto-fill runs on Pip&apos;s computer and always stops before the final submit.</span>
        </div>
      )}
      <Sheet open={confirm} onClose={() => setConfirm(false)} title={`Submit to ${job.company}?`}>
        <div className="stack">
          <p className="sub">Pip will press the final submit button on the {job.company} form for <b>{job.title}</b>. This sends your application and can&apos;t be undone.</p>
          <div className="row">
            <Button variant="go" size="lg" onClick={async () => { setConfirm(false); setErr(""); await act(() => api.applySubmit(id), { onError: (m) => setErr(`Not submitted. ${m}`) }); }}>Yes, submit to {job.company}</Button>
            <Button size="lg" onClick={() => setConfirm(false)}>Cancel</Button>
          </div>
        </div>
      </Sheet>
    </motion.section>
  );
}

export function Apply() {
  const { state, act, notReady, pending } = usePip();
  const apps = useMemo(() => state?.applications ?? {}, [state?.applications]);
  const ids = Object.keys(apps);
  const [cur, setCur] = useState(ids[0] ?? "");
  useEffect(() => { if (!cur && ids[0]) setCur(ids[0]); }, [cur, ids]);
  if (!state) return null;
  const targets = state.selected.filter((j) => !apps[j]);
  const byId = Object.fromEntries(state.jobs.map((j) => [j.id, j]));
  return (
    <div className="stack-lg">
      <StageHead eyebrow="Step 8 · Apply" title="Send it, on your terms"
        lead="Pip writes a tailored letter and answers for each job, can fill the form for you, and always stops before submit. You press the button." art={<LanesArt />} />
      {notReady.has("/api/v2/apply/prepare") ? <ComingOnline what="Applications" /> : (
        targets.length > 0 && (
          <div className="card row spread">
            <span className="small">{targets.length} job{targets.length === 1 ? "" : "s"} ready for an application pack: {targets.slice(0, 3).map((t) => byId[t]?.company).filter(Boolean).join(", ")}{targets.length > 3 ? "…" : ""}</span>
            {pending ? <Working label="Queuing your application packs…" /> : <Button variant="primary" onClick={() => act(() => api.applyPrepare(targets))}><Icon name="sparkle" />Prepare applications</Button>}
          </div>
        )
      )}
      <LayoutGroup>
        <div className="lanes" role="list" aria-label="Application status">
          {LANES.map((l) => {
            const items = ids.filter((id) => l.statuses.includes(apps[id].status));
            return (
              <div className="lane" key={l.title} role="listitem">
                <h4><span>{l.title}</span><span className="num">{items.length}</span></h4>
                {items.map((id) => (
                  <motion.button layout layoutId={`app-${id}`} transition={spring} key={id} className="lane-card" aria-pressed={cur === id} onClick={() => setCur(id)}>
                    <b>{apps[id].job.company}</b><span className="tiny">{apps[id].job.title}</span>
                    {apps[id].status === "filling" && <span className="tiny row tight"><span className="spin" aria-hidden />filling</span>}
                  </motion.button>
                ))}
              </div>
            );
          })}
        </div>
      </LayoutGroup>
      {cur && apps[cur] ? <Detail key={cur} id={cur} app={apps[cur]} /> : !ids.length && !targets.length && (
        <div className="soon"><p className="h4">Nothing to apply to yet</p><p className="small">Select jobs on the board, then come back here.</p></div>
      )}
    </div>
  );
}
