"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { api, asState } from "@/lib/api";
import { spring, stagger } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { CheckpointResult, Course, Person, QuizQuestion, Slide } from "@/lib/types";
import { speak, stopSpeaking } from "@/lib/voice";
import { CAST, Classroom, castName, type CastNames } from "../graphics/Classroom";
import { FitRing } from "../graphics/FitRing";
import { Button } from "../ui/Button";
import { ComingOnline } from "../ui/ComingOnline";
import { Select, StepLoader, useCycle, Working, type LoadStep } from "../ui/Controls";
import { CountUp } from "../ui/CountUp";
import { Icon } from "../ui/Icon";

/** The real phases of a course build, as a checklist (OpenMAIC: connect → outline → scenes; fallback: slides). */
function courseSteps(c: Course, names?: CastNames): LoadStep[] {
  const order = ["connect", "outline", "scenes", "ready"];
  const at = Math.max(0, order.indexOf(c.phase || "connect"));
  const st = (i: number): LoadStep["state"] => (i < at ? "done" : i === at ? "doing" : "todo");
  if (c.source === "pip" || c.phase === "slides") {
    return [
      { label: "Classroom service", detail: c.notice || "Not available right now", state: "error" },
      { label: `${castName("maya", names)} writes the slides`, detail: c.message, state: c.status === "succeeded" ? "done" : "doing" },
      { label: "Narration and checkpoints", state: c.status === "succeeded" ? "done" : "todo" },
    ];
  }
  const scene = c.total ? `Scene ${Math.min((c.scenes ?? 0) + 1, c.total)} of ${c.total}` : "Slides, quizzes, a simulation and a debate";
  return [
    { label: "Connecting and seating your class", detail: at === 0 ? c.message : `${castName("maya", names)}, ${names?.arif ?? "Arif"}, ${names?.lin ?? "Lin"} and ${names?.sam ?? "Sam"}`, state: st(0) },
    { label: "Writing the course outline", detail: at === 1 ? c.message : undefined, state: st(1) },
    { label: "Building scenes", detail: at === 2 ? scene : undefined, state: st(2) },
    { label: "Opening your classroom", state: st(3) },
  ];
}

/** Pip's built-in mini course (used when OpenMAIC isn't available): slides with spoken narration. */
function SlidePlayer({ slides, onSpeaker, names, counsellor }: { slides: Slide[]; onSpeaker: (id: string | null) => void; names?: CastNames; counsellor?: Person }) {
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [talking, setTalking] = useState(false);
  const s = slides[i];
  useEffect(() => () => { stopSpeaking(); onSpeaker(null); }, [onSpeaker]);
  const goTo = (n: number) => { stopSpeaking(); setTalking(false); onSpeaker(null); setDir(n > i ? 1 : -1); setI(n); };
  const narrate = async () => {
    if (talking) { stopSpeaking(); setTalking(false); onSpeaker(null); return; }
    setTalking(true); onSpeaker("maya");
    await speak(s.narration, undefined, counsellor?.voice ? { voice: counsellor.voice, style: counsellor.voice_style, gender: counsellor.gender } : { voice: "Leda", pitch: 1.1 });
    setTalking(false); onSpeaker(null);
  };
  return (
    <div className="stack" onKeyDown={(e) => { if (e.key === "ArrowRight" && i < slides.length - 1) goTo(i + 1); if (e.key === "ArrowLeft" && i > 0) goTo(i - 1); }}>
      <div style={{ position: "relative", overflow: "hidden", borderRadius: 20, border: "1px solid var(--line)", background: "var(--panel)", minHeight: 300 }} aria-roledescription="slide" aria-label={`Slide ${i + 1} of ${slides.length}`}>
        <AnimatePresence mode="popLayout" custom={dir} initial={false}>
          <motion.div key={i} custom={dir} initial={{ opacity: 0, x: dir * 60 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -60 }} transition={spring}
            style={{ padding: "32px 36px", display: "grid", gap: 16 }}>
            <span className="pill brand" style={{ justifySelf: "start" }}>{s.skill}</span>
            <h3 className="h2">{s.title}</h3>
            <ul className="stack" style={{ gap: 10, margin: 0, paddingLeft: 22 }}>
              {s.bullets.map((b, k) => <motion.li key={k} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={stagger(k + 1, 0.12)} style={{ fontSize: "var(--t-17)" }}>{b}</motion.li>)}
            </ul>
          </motion.div>
        </AnimatePresence>
      </div>
      <details className="small"><summary style={{ cursor: "pointer", minHeight: 32 }}>Narration ({castName("maya", names)})</summary><p style={{ marginTop: 8 }}>{s.narration}</p></details>
      <div className="row spread">
        <div className="row tight">
          <Button icon aria-label="Previous slide" disabled={i === 0} onClick={() => goTo(i - 1)}><Icon name="back" /></Button>
          <span className="small num" aria-live="polite">{i + 1} / {slides.length}</span>
          <Button icon aria-label="Next slide" disabled={i === slides.length - 1} onClick={() => goTo(i + 1)}><Icon name="arrow" /></Button>
        </div>
        <Button variant={talking ? "default" : "primary"} onClick={narrate}><Icon name={talking ? "mute" : "speaker"} />{talking ? "Stop" : "Play narration"}</Button>
      </div>
      <div className="progress" aria-hidden><motion.i animate={{ scaleX: (i + 1) / slides.length }} transition={spring} /></div>
    </div>
  );
}

function Checkpoint({ skill, score, onDone }: { skill: string; score?: number; onDone: (before: number) => void }) {
  const { act, notReady, state, refresh } = usePip();
  const [qs, setQs] = useState<QuizQuestion[] | null>(null);
  const [ans, setAns] = useState<Record<number, string>>({});
  const [result, setResult] = useState<{ score: number; feedback?: CheckpointResult["feedback"] } | null>(score != null ? { score } : null);
  const [busy, setBusy] = useState<"" | "quiz" | "grade">("");
  const [err, setErr] = useState("");
  const off = notReady.has("/api/v2/quiz") || notReady.has("/api/v2/checkpoint");
  const writing = useCycle([`Writing questions about ${skill}…`, "Checking each answer key…", "Adding an interview-style question…"], busy === "quiz", 2600);
  const grading = useCycle(["Marking your multiple-choice answers…", "Grading your written answer…", "Writing feedback…"], busy === "grade", 2400);

  const start = async () => {
    setBusy("quiz"); setErr("");
    const r = await act(() => api.quiz(skill), { onError: (m) => setErr(`Couldn't write the quiz. ${m}`) });
    setBusy("");
    if (r) { setQs(r.questions); setAns({}); setResult(null); }
  };
  const submit = async () => {
    if (!qs) return;
    const before = state?.analysis?.summary.avg_now ?? 0;
    setBusy("grade"); setErr("");
    // On failure the quiz and the user's answers stay on screen; only the message changes.
    const r = await act(() => api.checkpoint(skill, qs.map((q, i) => ({ q: q.q, a: ans[i] ?? "" }))),
      { onError: (m) => setErr(`Couldn't grade it. ${m} Your answers are kept.`) });
    setBusy("");
    if (r) {
      setResult({ score: r.result?.score ?? r.course?.checkpoints?.[skill] ?? 0, feedback: r.result?.feedback });
      setQs(null);
      if (!asState(r)) await refresh();
      onDone(before);
    }
  };

  return (
    <article className={`card stack${qs ? " quiz-open" : ""}`} style={{ gap: 12 }}>
      <div className="row spread">
        <h3 className="h4" style={{ fontSize: "var(--t-17)" }}>{skill}</h3>
        {result ? <span className={`pill ${result.score >= 70 ? "have" : "miss"}`}>{result.score >= 70 ? "Proven" : "Keep practising"}</span> : <span className="pill neutral">Checkpoint</span>}
      </div>
      <AnimatePresence mode="wait">
        {result && !qs ? (
          <motion.div key="r" className="row" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", bounce: 0.4, duration: 0.6 }}>
            <FitRing value={result.score / 100} size={72} label={`Checkpoint score ${result.score}`} />
            <div className="stack" style={{ gap: 4, flex: 1, minWidth: 160 }}>
              <b className="h3"><CountUp to={result.score} />/100</b>
              <span className="small">{result.score >= 70 ? "70+ means Pip counts this skill as proven." : "Score 70+ to count it as proven."}</span>
            </div>
            {result.feedback && result.feedback.length > 0 && (
              <ul className="stack" style={{ gap: 4, margin: 0, padding: 0, listStyle: "none", width: "100%" }}>
                {result.feedback.map((f, i) => (
                  <motion.li key={i} className="small" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={stagger(i, 0.08)}
                    style={{ display: "grid", gridTemplateColumns: "20px 1fr", gap: 6 }}>
                    <span style={{ color: f.correct ? "var(--mint-ink)" : "var(--amber-ink)" }}><Icon name={f.correct ? "check" : "alert"} size={14} /></span>
                    <span><b style={{ color: "var(--ink)", fontWeight: 600 }}>{f.q}</b> {f.note}</span>
                  </motion.li>
                ))}
              </ul>
            )}
            {busy === "quiz" ? <Working label={writing} /> : <Button size="sm" onClick={start} disabled={!!busy || off}>Retake</Button>}
          </motion.div>
        ) : qs ? (
          <motion.div key="q" className="stack" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {qs.map((q, i) => (
              <fieldset key={i} className="quiz-q" style={{ margin: 0 }}>
                <legend className="small" style={{ fontWeight: 650, color: "var(--ink)", padding: 0, marginBottom: 6 }}>{i + 1}. {q.q}</legend>
                {q.kind === "mcq" && q.options?.length ? (
                  <div className="stack" style={{ gap: 6 }}>
                    {q.options.map((o) => <button type="button" key={o} className="opt-btn" aria-pressed={ans[i] === o} onClick={() => setAns((a) => ({ ...a, [i]: o }))}>{o}</button>)}
                  </div>
                ) : (
                  <textarea className="textarea" style={{ minHeight: 80 }} aria-label={`Answer ${i + 1}`} value={ans[i] ?? ""} onChange={(e) => setAns((a) => ({ ...a, [i]: e.target.value }))} />
                )}
              </fieldset>
            ))}
            {busy === "grade" ? <Working label={grading} /> : (
              <Button variant="primary" onClick={submit}>{err ? "Submit again" : "Submit for grading"}</Button>
            )}
          </motion.div>
        ) : off ? (
          <p className="small" key="off">Checkpoint quizzes are coming online.</p>
        ) : (
          <motion.div key="s" className="row spread"><span className="small">A short AI-graded quiz. 70+ proves the skill.</span>
            {busy === "quiz" ? <Working label={writing} /> : <Button size="sm" onClick={start}>{err ? "Try again" : "Take checkpoint"}</Button>}</motion.div>
        )}
      </AnimatePresence>
      {err && <p className="small" role="alert" style={{ color: "var(--amber-ink)" }}><Icon name="alert" size={14} /> {err}</p>}
    </article>
  );
}

export function Prepare() {
  const { state, act, notReady, go } = usePip();
  const [starting, setStarting] = useState(false);
  const [startErr, setStartErr] = useState("");
  const prepJobs = useMemo(() => Object.entries(state?.plan ?? {}).filter(([, c]) => c === "prepare").map(([id]) => id), [state?.plan]);
  const byId = useMemo(() => Object.fromEntries((state?.jobs ?? []).map((j) => [j.id, j])), [state?.jobs]);
  const [jobId, setJobId] = useState(state?.course?.job_id || prepJobs[0] || "");
  const [speaker, setSpeaker] = useState<string | null>(null);
  const [talker, setTalker] = useState<string | null>(null); // who the slide narration voices
  const [rise, setRise] = useState<{ from: number; to: number } | null>(null);
  const course = state?.course;
  const names = course?.cast;
  const needCast = !names && Object.values(state?.plan ?? {}).includes("prepare");
  // Draw this user's local cast once, so the page shows the people who will teach the course.
  useEffect(() => { if (needCast) void act(() => api.courseCast(), { quiet: true, onError: () => {} }); }, [needCast, act]);
  const isLocal = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
  const live = course?.status === "running" || course?.status === "queued" || course?.status === "succeeded";
  useEffect(() => {
    if (!live || course?.slides?.length) { setSpeaker(null); return; }
    let i = 0;
    const t = setInterval(() => { setSpeaker(CAST[i++ % CAST.length].id); }, 2600);
    return () => clearInterval(t);
  }, [live, course?.slides?.length]);

  const gapSkills = useMemo(() => {
    const out = new Set<string>();
    for (const id of prepJobs) for (const g of state?.analysis?.decisions?.[id]?.gaps ?? []) out.add(g.skill);
    return [...out];
  }, [prepJobs, state?.analysis]);
  const nice = (k: string) => state?.analysis?.radar.find((r) => r.key === k)?.skill ?? k;

  if (!state) return null;
  const off = notReady.has("/api/v2/course");
  const after = (before: number) => { const to = state.analysis?.summary.avg_now ?? before; setRise({ from: before, to }); };
  // After a checkpoint the server rescored; show the new average (state refreshes on the next poll/action).
  const nowAvg = state.analysis?.summary.avg_now ?? 0;

  return (
    <div className="stack-lg">
      <div className="grid-2" style={{ alignItems: "center", gap: 32 }}>
        <div className="stack" style={{ gap: 12 }}>
          <span className="eyebrow">Step 4 · Prepare</span>
          <h1 className="display">Your classroom</h1>
          <p className="lead">A short course built from your gaps, taught by {castName("maya", names)} with candidates {names?.arif ?? "Arif"} and {names?.lin ?? "Lin"}, and reviewed by {names?.sam ?? "Sam"}. Checkpoints prove each skill and lift your chances.</p>
        </div>
        <div aria-live="polite">
          <Classroom speaking={talker ?? speaker} names={names} faces={course?.people} />
          {(talker ?? speaker) && <p className="tiny" style={{ textAlign: "center" }}>{castName((talker ?? speaker)!, names)} is speaking</p>}
        </div>
      </div>

      {!prepJobs.length && (
        <div className="soon"><p className="h4">Nothing to prepare</p><p className="small">You chose to apply now for every job. You can change that on the Analysis step.</p>
          <Button onClick={() => go("cv")}>Go to CV<Icon name="arrow" /></Button></div>
      )}

      {prepJobs.length > 0 && (
        <section className="card pad-lg stack" aria-labelledby="course-h">
          <div className="row spread">
            <h2 id="course-h" className="h4">Course</h2>
            {prepJobs.length > 1 && (
              <div style={{ minWidth: 240, maxWidth: 380 }}>
                <Select label="Course for job" value={jobId} onChange={setJobId} compact disabled={course?.status === "running" || course?.status === "queued"}
                  options={prepJobs.map((id) => ({ value: id, label: `${byId[id]?.title ?? id} · ${byId[id]?.company ?? ""}` }))} />
              </div>
            )}
          </div>
          {off ? <ComingOnline what="The classroom" /> : course?.status === "succeeded" && !course.url && course.slides?.length ? (
            <div className="stack">
              {course.notice && <p className="small" role="note" style={{ color: "var(--amber-ink)" }}><Icon name="alert" size={14} /> {course.notice}</p>}
              <p className="small">{course.message || "Pip's mini course"}</p>
              <SlidePlayer slides={course.slides} onSpeaker={setTalker} names={names} counsellor={course.people?.maya} />
            </div>
          ) : course?.status === "succeeded" && (course.embed_url || course.url) ? (
            <div className="stack">
              <div className="row">
                {course.url && <a className="btn primary lg" href={course.url} target="_blank" rel="noreferrer"><Icon name="ext" />Open classroom</a>}
                <span className="small">Opens in a new tab. Enter the same passcode once if asked.</span>
              </div>
              {/* The classroom's access cookie is SameSite=Lax, so embedding only works when Pip runs on localhost. */}
              {isLocal && course.embed_url && (
                <iframe className="frame" src={course.embed_url} title="Pip classroom" style={{ height: "min(70vh, 640px)" }} allow="autoplay; microphone; fullscreen" />
              )}
            </div>
          ) : course && (course.status === "running" || course.status === "queued") ? (
            <StepLoader title={`Building your ${byId[course.job_id ?? ""]?.company ?? ""} course`.replace("  ", " ")} steps={courseSteps(course, names)}
              note={<span className="small">Usually 1–3 minutes{course.total ? ` · ${Math.round(course.progress)}%` : ""}. You can take the checkpoints below meanwhile.</span>} />
          ) : (
            <div className="stack">
              {(course?.status === "failed" || startErr || (course?.status === "succeeded" && !course.url && !course.slides?.length)) && (
                <p className="small" role="alert" style={{ color: "var(--amber-ink)" }}>
                  <Icon name="alert" size={14} /> {startErr || (course?.status === "failed" ? `The course couldn't be built: ${course.message || "unknown problem"}.` : "The last course came back empty.")} Press Start to try again.
                </p>
              )}
              <div className="row spread">
                <p className="small" style={{ maxWidth: 520 }}>{`Covers ${gapSkills.length ? gapSkills.map(nice).join(", ") : "the skills this job values most"} for ${byId[jobId]?.company ?? "this job"}.`}</p>
                {starting ? <Working label="Sending your gaps to the classroom…" /> : (
                  <Button variant="primary" size="lg" disabled={!jobId} onClick={async () => {
                    setStarting(true); setStartErr("");
                    await act(() => api.course(jobId), { onError: (m) => setStartErr(`Couldn't start the course. ${m}`) });
                    setStarting(false);
                  }}><Icon name="play" />{course?.status === "failed" || startErr ? "Try again" : "Start my course"}</Button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {gapSkills.length > 0 && (
        <section className="stack" aria-labelledby="cp-h">
          <div className="row spread">
            <h2 id="cp-h" className="h3">Checkpoints</h2>
            <span className="small" aria-live="polite">
              Average chance now <b className="num" style={{ color: "var(--ink)" }}>{rise ? <CountUp to={nowAvg} decimals={1} suffix="%" /> : `${nowAvg}%`}</b>
              {rise && nowAvg > rise.from && <motion.span initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="pill have" style={{ marginLeft: 8 }}>▲ +{(nowAvg - rise.from).toFixed(1)}</motion.span>}
            </span>
          </div>
          <div className="grid-2">
            {gapSkills.map((k, i) => (
              <motion.div key={k} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={stagger(i, 0.06)}>
                <Checkpoint skill={nice(k)} score={course?.checkpoints?.[k] ?? course?.checkpoints?.[nice(k)]} onDone={after} />
              </motion.div>
            ))}
          </div>
        </section>
      )}

      <div className="row"><Button variant="primary" size="lg" onClick={() => go("projects")}>Next: projects<Icon name="arrow" /></Button></div>
    </div>
  );
}
