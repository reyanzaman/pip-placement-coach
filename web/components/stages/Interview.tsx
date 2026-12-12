"use client";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { spring } from "@/lib/motion";
import { usePip } from "@/lib/store";
import { listen, setDefaultSpeaker, speechSupported, stopSpeaking } from "@/lib/voice";
import { Readiness, Waveform } from "../graphics/Waveform";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { StageHead } from "../ui/StageHead";
import { ArenaPanel } from "./Arena";
import { Logo } from "./Jobs";

type Mode = "regular" | "competitive";
const MODES: { value: Mode; label: string; rec?: boolean }[] = [{ value: "competitive", label: "Competitive interview", rec: true }, { value: "regular", label: "Regular interview" }];

function Regular({ jobId }: { jobId: string }) {
  const { state, ask, setMood } = usePip();
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const stop = useRef<() => void>(() => {});
  const job = state?.jobs.find((j) => j.id === jobId);
  const r = state?.interview?.[jobId];
  useEffect(() => () => stop.current(), []);
  // While this one-to-one is open, the chat's spoken replies use the interviewer's own voice (not Pip's).
  const iv = r?.interviewer;
  useEffect(() => { setDefaultSpeaker(iv?.voice ? { voice: iv.voice, style: iv.voice_style, gender: iv.gender } : null); return () => setDefaultSpeaker(null); }, [iv?.voice, iv?.voice_style, iv?.gender]);
  const mic = () => {
    if (listening) { stop.current(); return; }
    stopSpeaking();
    setListening(true); setMood("listening"); setHeard("");
    let fin = "";
    stop.current = listen((t, f) => { setHeard(t); if (f) fin = t; }, (err) => {
      setListening(false); setMood("idle");
      if (err) setHeard(err); else if (fin.trim()) ask(fin.trim(), { voice: true });
    });
  };
  return (
    <section className="card pad-lg stack" style={{ gap: 20 }}>
      <div className="grid-2" style={{ alignItems: "center", gap: 24 }}>
        <div className="stack">
          <h3 className="h3">Mock interview with Pip</h3>
          <p className="sub" style={{ fontSize: "var(--t-15)" }}>A strict interviewer for {job ? `${job.title} at ${job.company}` : "this job"} asks five questions, one at a time, presses you on vague answers, and scores each one. Answer out loud or type in the chat.</p>
          <div className="row">
            <Button variant="primary" size="lg" onClick={() => ask(job ? `Run a mock interview for ${job.title} at ${job.company}` : "Run a mock interview for my top job", { voice: true })}><Icon name="play" />Start mock interview</Button>
            {speechSupported() && <Button size="lg" variant={listening ? "danger" : "default"} onClick={mic} aria-pressed={listening}><Icon name="mic" />{listening ? "Stop" : "Answer by voice"}{!listening && <span className="rec-badge">Recommended</span>}</Button>}
          </div>
          <p className="small" aria-live="polite">{heard || (speechSupported() ? "Voice works in Chrome and Edge. Pip's replies are spoken aloud." : "Voice input needs Chrome or Edge; typing works everywhere.")}</p>
        </div>
        <div className="stack" style={{ justifyItems: "center" }}>
          <Waveform active={listening} tone={listening ? "red" : "brand"} bars={28} />
          <div style={{ width: "100%" }}><Readiness value={r?.readiness ?? 0} /></div>
          <span className="tiny">{r?.turns ? `${r.turns} answers practised` : "Not practised yet"}</span>
        </div>
      </div>
    </section>
  );
}

export function Interview() {
  const { state } = usePip();
  const ids = state?.selected?.length ? state.selected : Object.keys(state?.plan ?? {});
  const jobs = (state?.jobs ?? []).filter((j) => ids.includes(j.id));
  const [jobId, setJobId] = useState(state?.arena?.job_id && ids.includes(state.arena.job_id) ? state.arena.job_id : jobs[0]?.id ?? "");
  const [mode, setMode] = useState<Mode>("competitive");
  return (
    <div className="stack-lg">
      <StageHead eyebrow="Step 7 · Interview" title="Practise until it's easy"
        lead="A competitive panel against three AI rivals, or a one-to-one with a strict interviewer. Both use your real jobs."
        art={<div style={{ display: "grid", placeItems: "center", height: "100%" }}><Waveform active bars={18} /></div>} />
      {!jobs.length ? (
        <div className="soon"><p className="h4">Pick some jobs first</p><p className="small">Interviews are tailored to the jobs you selected on the board.</p></div>
      ) : (
        <>
          <div className="stack" style={{ gap: 8 }}>
            <span className="label" id="ij">Job</span>
            <div className="chips" role="radiogroup" aria-labelledby="ij">
              {jobs.map((j) => (
                <button key={j.id} type="button" role="radio" aria-checked={jobId === j.id} aria-pressed={jobId === j.id} className="chip" style={{ minHeight: 48, paddingLeft: 6 }} onClick={() => setJobId(j.id)}>
                  <Logo job={j} size={32} /><span style={{ textAlign: "left", lineHeight: 1.2 }}>{j.title}<span className="tiny" style={{ display: "block" }}>{j.company}</span></span>
                </button>
              ))}
            </div>
          </div>
          <div className="seg" role="group" aria-label="Interview mode">
            {MODES.map((o) => (
              <button key={o.value} type="button" aria-pressed={mode === o.value} onClick={() => setMode(o.value)}>
                {mode === o.value && <motion.span layoutId="seg-interview-mode" className="seg-pill" transition={spring} />}
                <span>{o.label}{o.rec && <span className="rec-badge">Recommended</span>}</span>
              </button>
            ))}
          </div>
          {mode === "regular" ? <Regular jobId={jobId} /> : <ArenaPanel key={jobId} jobId={jobId} />}
        </>
      )}
    </div>
  );
}
