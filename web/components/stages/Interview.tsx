"use client";
import { useEffect, useRef, useState } from "react";
import { usePip } from "@/lib/store";
import { listen, speechSupported, stopSpeaking } from "@/lib/voice";
import { Readiness, Waveform } from "../graphics/Waveform";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { StageHead } from "../ui/StageHead";
import { ArenaPanel } from "./Arena";
import { Logo } from "./Jobs";

type Mode = "regular" | "competitive";

function Regular({ jobId }: { jobId: string }) {
  const { state, ask, setMood } = usePip();
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const stop = useRef<() => void>(() => {});
  const job = state?.jobs.find((j) => j.id === jobId);
  const r = state?.interview?.[jobId];
  useEffect(() => () => stop.current(), []);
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
          <p className="sub" style={{ fontSize: "var(--t-15)" }}>Pip plays the interviewer for {job ? `${job.title} at ${job.company}` : "this job"}, asks one question at a time, and gives feedback on each answer. Answer out loud or type in the chat.</p>
          <div className="row">
            <Button variant="primary" size="lg" onClick={() => ask(`Run a mock interview for job ${jobId}`, { voice: true })}><Icon name="play" />Start mock interview</Button>
            {speechSupported() && <Button size="lg" variant={listening ? "danger" : "default"} onClick={mic} aria-pressed={listening}><Icon name="mic" />{listening ? "Stop" : "Answer by voice"}</Button>}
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
  const [mode, setMode] = useState<Mode>(state?.arena ? "competitive" : "regular");
  return (
    <div className="stack-lg">
      <StageHead eyebrow="Step 7 · Interview" title="Practise until it's easy"
        lead="A calm one-to-one with Pip, or a competitive panel against three AI rivals. Both use your real jobs."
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
          <Segmented<Mode> label="Interview mode" value={mode} onChange={setMode}
            options={[{ value: "regular", label: "Regular interview" }, { value: "competitive", label: "Competitive interview" }]} />
          {mode === "regular" ? <Regular jobId={jobId} /> : <ArenaPanel key={jobId} jobId={jobId} />}
        </>
      )}
    </div>
  );
}
