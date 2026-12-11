"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, NotReadyError } from "@/lib/api";
import { spring, stagger } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { Arena, ArenaCandidate, ArenaResult, PipState } from "@/lib/types";
import { listen, speak, speechSupported, stopSpeaking } from "@/lib/voice";
import { Waveform } from "../graphics/Waveform";
import { Button } from "../ui/Button";
import { ComingOnline } from "../ui/ComingOnline";
import { CountUp } from "../ui/CountUp";
import { Icon } from "../ui/Icon";

const COLORS: Record<string, string> = { user: "#5848e0", rival_strong: "#0e9a68", rival_peer: "#0a72c9", rival_talker: "#b06a00", interviewer: "#1d1d1f" };
const FALLBACK: Record<string, { pitch: number; rate: number; voiceIndex: number }> = {
  interviewer: { pitch: 0.9, rate: 0.98, voiceIndex: 0 }, rival_strong: { pitch: 1.05, rate: 1.05, voiceIndex: 1 },
  rival_peer: { pitch: 1.2, rate: 1, voiceIndex: 2 }, rival_talker: { pitch: 0.95, rate: 1.12, voiceIndex: 3 },
};
const KIND: Record<string, string> = { behavioural: "Behavioural", technical: "Technical", situational: "Situational", why: "Motivation" };

function Seat({ c, speaking, answered, size = 64, label = true }: { c: { key: string; name: string; you?: boolean }; speaking: boolean; answered?: boolean; size?: number; label?: boolean }) {
  const reduce = useReducedMotion();
  const color = COLORS[c.key] ?? "#5848e0";
  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 6, position: "relative" }}>
      <div style={{ position: "relative", width: size, height: size }}>
        {speaking && !reduce && (
          <motion.span aria-hidden style={{ position: "absolute", inset: 0, borderRadius: "50%", border: `3px solid ${color}` }}
            animate={{ scale: [1, 1.45], opacity: [0.8, 0] }} transition={{ duration: 1, repeat: Infinity }} />
        )}
        <motion.span animate={{ scale: speaking ? 1.08 : 1, opacity: answered === false ? 0.55 : 1 }} transition={spring}
          style={{ position: "absolute", inset: 0, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontWeight: 800, fontSize: size * 0.36,
            background: `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${color} 60%, white), ${color})`, boxShadow: speaking ? `0 0 0 4px color-mix(in srgb, ${color} 30%, transparent), var(--shadow-2)` : "var(--shadow-1)" }}>
          {c.name.trim()[0]?.toUpperCase()}
        </motion.span>
        {answered && <span aria-label="answered" style={{ position: "absolute", right: -2, bottom: -2, width: 20, height: 20, borderRadius: "50%", background: "var(--mint)", color: "#fff", display: "grid", placeItems: "center", border: "2px solid var(--panel)" }}><Icon name="check" size={12} /></span>}
      </div>
      {label && <b style={{ fontSize: 13, textAlign: "center", lineHeight: 1.2 }}>{c.you && c.name !== "You" ? `${c.name} (you)` : c.name}</b>}
    </div>
  );
}

function Result({ a, onAgain, onApply }: { a: Arena; onAgain: () => void; onApply: () => void }) {
  const r = a.result as ArenaResult;
  const board = [...r.board].sort((x, y) => y.total - x.total);
  const winner = board[0];
  const user = board.find((b) => b.you);
  const deliveries = a.rounds.map((x) => x.delivery).filter(Boolean) as NonNullable<Arena["rounds"][number]["delivery"]>[];
  const spoken = deliveries.filter((d) => d.spoken && d.wpm);
  const wpm = spoken.length ? Math.round(spoken.reduce((s, d) => s + d.wpm, 0) / spoken.length) : null;
  const fillers = deliveries.reduce((s, d) => s + (d.fillers || 0), 0);
  const words = deliveries.reduce((s, d) => s + (d.words || 0), 0);
  return (
    <div className="stack-lg">
      <motion.section className="card pad-lg" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={spring}
        style={{ textAlign: "center", display: "grid", justifyItems: "center", gap: 12, background: r.you_won ? "linear-gradient(180deg, var(--mint-soft), var(--panel))" : "linear-gradient(180deg, var(--brand-soft), var(--panel))" }}>
        <motion.svg width="56" height="40" viewBox="0 0 56 40" initial={{ y: -30, opacity: 0, rotate: -12 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5, duration: 0.8, delay: 0.3 }} aria-hidden>
          <path d="M4 34 L8 8 L20 20 L28 4 L36 20 L48 8 L52 34 Z" fill="#f5b301" stroke="#b07d00" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="28" cy="4" r="3" fill="#fff3c4" /><circle cx="8" cy="8" r="3" fill="#fff3c4" /><circle cx="48" cy="8" r="3" fill="#fff3c4" />
        </motion.svg>
        <Seat c={{ key: winner?.key ?? "user", name: winner?.name ?? r.winner, you: winner?.you }} speaking={false} size={84} />
        <h2 className="h2">{r.you_won ? "You got the offer." : `${r.winner} got the offer.`}</h2>
        <p className="sub">{r.you_won ? "The panel ranked you first." : `You placed #${r.rank} of ${board.length}.`} {a.title} at {a.company}.</p>
      </motion.section>

      <section className="card pad-lg" aria-labelledby="lb-h">
        <h3 id="lb-h" className="h4" style={{ marginBottom: 16 }}>Leaderboard</h3>
        <ol className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 12 }}>
          {board.map((b, i) => (
            <motion.li key={b.key} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={stagger(i, 0.15)}
              style={{ display: "grid", gridTemplateColumns: "32px 1fr auto", gap: 12, alignItems: "center", padding: 12, borderRadius: 14, background: b.you ? "var(--brand-soft)" : "var(--panel-2)", border: "1px solid var(--line)" }}>
              <b className="h4 num" style={{ textAlign: "center" }}>{i + 1}</b>
              <div className="stack" style={{ gap: 6, minWidth: 0 }}>
                <b>{b.name}{b.you && b.name !== "You" ? " (you)" : ""}{i === 0 ? " 👑" : ""}</b>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 6 }}>
                  {b.criteria.map((c) => (
                    <div key={c.key} className="tiny" style={{ display: "grid", gap: 2 }}>
                      <span>{c.label} <span className="num">{c.score}</span></span>
                      <span className="progress" style={{ height: 6 }}><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: c.score / 10 }} transition={{ ...spring, duration: 0.9, delay: 0.3 + i * 0.15 }} style={{ background: COLORS[b.key] ?? "var(--brand)" }} /></span>
                    </div>
                  ))}
                </div>
              </div>
              <b className="h3"><CountUp to={b.total} decimals={1} /></b>
            </motion.li>
          ))}
        </ol>
      </section>

      <div className="grid-2" style={{ alignItems: "start" }}>
        <section className="card stack" aria-labelledby="why-h">
          <h3 id="why-h" className="card-title">Why {r.winner} was chosen</h3>
          {r.why.map((w) => (
            <div key={w.vs} className="stack" style={{ gap: 4, padding: 12, borderRadius: 12, background: w.you ? "var(--brand-soft)" : "var(--panel-2)" }}>
              <b className="small" style={{ color: "var(--ink)" }}>vs {w.you ? "you" : w.vs} · ahead by <span className="num">{w.margin}</span> points</b>
              <ul style={{ margin: 0, paddingLeft: 18 }} className="small">{w.edges.map((e) => <li key={e}>{e}</li>)}</ul>
            </div>
          ))}
          {r.market_note && <p className="small"><b style={{ color: "var(--ink)" }}>Market note:</b> {r.market_note}</p>}
        </section>
        <div className="stack">
          {user && (
            <section className="card stack" aria-labelledby="del-h">
              <h3 id="del-h" className="card-title">Your delivery</h3>
              <div className="kpis" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
                <div className="kpi"><b>{wpm ?? "—"}</b><span>words / min{wpm ? ` · ${spoken[spoken.length - 1]?.pace ?? ""}` : " (typed)"}</span></div>
                <div className="kpi"><b>{fillers}</b><span>fillers (um, like)</span></div>
                <div className="kpi"><b>{words}</b><span>words in total</span></div>
              </div>
            </section>
          )}
          <section className="card stack" aria-labelledby="sw-h">
            <h3 id="sw-h" className="card-title">Strengths and weaknesses</h3>
            {board.map((b) => (
              <div key={b.key} className="small" style={{ display: "grid", gap: 2 }}>
                <b style={{ color: "var(--ink)" }}>{b.name}{b.you && b.name !== "You" ? " (you)" : ""}</b>
                <span><span className="pill have">+</span> {b.strength}</span>
                <span><span className="pill miss">−</span> {b.weakness}</span>
              </div>
            ))}
          </section>
        </div>
      </div>
      <div className="row">
        <Button variant="primary" size="lg" onClick={onAgain}><Icon name="play" />Practise again</Button>
        <Button size="lg" onClick={onApply}>Back to Apply<Icon name="arrow" /></Button>
      </div>
    </div>
  );
}

/** Competitive interview: the user and three AI rivals face one panel; code picks the winner. */
export function ArenaPanel({ jobId }: { jobId: string }) {
  const { state, setState, go, setMood } = usePip();
  const a = state?.arena && state.arena.job_id === jobId ? state.arena : null;
  const [phase, setPhase] = useState<"idle" | "starting" | "sending" | "playback">("idle");
  const [err, setErr] = useState("");
  const [off, setOff] = useState(false);
  const [text, setText] = useState("");
  const [sound, setSound] = useState(true);
  const [listening, setListening] = useState(false);
  const [speaker, setSpeaker] = useState<string | null>(null);
  const [shown, setShown] = useState(0); // rival answers revealed in the current playback
  const [elapsed, setElapsed] = useState(0);
  const spokenRef = useRef<{ t0: number; secs: number | null; spoken: boolean }>({ t0: 0, secs: null, spoken: false });
  const stopRef = useRef<() => void>(() => {});
  const skipRef = useRef<"none" | "next" | "all">("none");
  const playRound = useRef<number>(-1);

  const rivals = useMemo(() => (a?.candidates ?? []).filter((c) => !c.you), [a]);
  const user = a?.candidates.find((c) => c.you) ?? { key: "user", name: "You", you: true };
  const call = useCallback(async (fn: () => Promise<PipState>) => {
    setErr("");
    try { const s = await fn(); setState(s); return s; }
    catch (e) {
      if (e instanceof NotReadyError) setOff(true);
      else if (e instanceof ApiError && e.status === 503) setErr("Pip's panel is busy — send again.");
      else setErr(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [setState]);

  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const say = useCallback(async (key: string, line: string, voice?: string) => {
    if (!alive.current) return;
    setSpeaker(key);
    if (sound) { setMood("speaking"); await speak(line, undefined, { voice, ...FALLBACK[key] }); setMood("idle"); }
    else await new Promise((r) => setTimeout(r, Math.min(4000, 900 + line.length * 18)));
    setSpeaker(null);
  }, [sound, setMood]);

  // Ask the current question aloud whenever a new one appears.
  const asked = useRef("");
  const q = a && a.status === "answering" ? a.questions[a.turn] : null;
  useEffect(() => {
    if (!a || !q || phase === "playback" || asked.current === `${a.job_id}-${a.turn}`) return;
    asked.current = `${a.job_id}-${a.turn}`;
    setElapsed(0);
    void say("interviewer", q.text, a.interviewer.voice || "Achird");
  }, [a, q, phase, say]);
  useEffect(() => {
    if (!q || phase !== "idle") return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [q, phase]);
  useEffect(() => () => { stopSpeaking(); stopRef.current(); }, []);

  const playback = useCallback(async (arena: Arena, idx: number) => {
    const round = arena.rounds[idx];
    if (!round) return;
    playRound.current = idx; skipRef.current = "none";
    setPhase("playback"); setShown(0);
    for (let i = 0; i < rivals.length || i < arena.candidates.filter((c) => !c.you).length; i++) {
      const c = arena.candidates.filter((x) => !x.you)[i];
      if (!c) break;
      if ((skipRef.current as string) === "all") break;
      skipRef.current = "none";
      setShown(i + 1);
      await say(c.key, round.answers[c.key] ?? "", c.voice);
    }
    setShown(99); setSpeaker(null); setPhase("idle");
  }, [rivals.length, say]);

  const start = async () => { setPhase("starting"); stopSpeaking(); asked.current = ""; await call(() => api.arenaStart(jobId)); setPhase("idle"); };
  const send = async () => {
    const ans = text.trim();
    if (!ans || !a) return;
    stopRef.current(); stopSpeaking();
    const idx = a.turn;
    const meta = spokenRef.current;
    setPhase("sending");
    const s = await call(() => api.arenaAnswer(ans, meta.spoken ? meta.secs : null, meta.spoken));
    if (!s?.arena) { setPhase("idle"); return; } // 503: keep the typed answer
    setText(""); spokenRef.current = { t0: 0, secs: null, spoken: false };
    await playback(s.arena, idx);
  };
  const mic = () => {
    if (listening) { stopRef.current(); return; }
    stopSpeaking();
    setListening(true); setMood("listening");
    const base = text ? text.trim() + " " : "";
    spokenRef.current = { t0: performance.now(), secs: null, spoken: true };
    stopRef.current = listen((t, fin) => {
      setText(base + t);
      if (fin) spokenRef.current.secs = Math.round((performance.now() - spokenRef.current.t0) / 100) / 10;
    }, (e) => { setListening(false); setMood("idle"); if (e) setErr(e); });
  };

  // Stuck judging: retry once automatically, then offer a button.
  const judged = useRef(false);
  useEffect(() => {
    if (a?.status !== "judging" || phase === "playback" || judged.current) return;
    judged.current = true;
    const t = setTimeout(() => void call(() => api.arenaJudge()), 2500);
    return () => clearTimeout(t);
  }, [a?.status, phase, call]);

  if (off) return <ComingOnline what="The competitive interview" />;
  if (!a) {
    return (
      <div className="card pad-lg stack" style={{ justifyItems: "center", textAlign: "center" }}>
        <div className="row" style={{ justifyContent: "center", gap: 16 }}>
          {["user", "rival_strong", "rival_peer", "rival_talker"].map((k, i) => (
            <motion.div key={k} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={stagger(i, 0.1)}>
              <Seat c={{ key: k, name: k === "user" ? "You" : "?", you: k === "user" }} speaking={false} size={56} />
            </motion.div>
          ))}
        </div>
        <h3 className="h3">Four candidates. One offer.</h3>
        <p className="sub" style={{ maxWidth: 560 }}>You and three AI rivals with similar profiles answer the same four questions. A blind panel scores everyone, and code picks the winner.</p>
        <Button variant="primary" size="lg" onClick={start} disabled={phase === "starting"}>{phase === "starting" ? <><span className="spin" aria-hidden />Seating the panel…</> : <><Icon name="play" />Enter the panel room</>}</Button>
        {err && <p className="err" role="alert">{err}</p>}
      </div>
    );
  }
  if (a.status === "done" && a.result && phase !== "playback") {
    return <Result a={a} onAgain={start} onApply={() => go("apply")} />;
  }

  const curIdx = phase === "playback" ? playRound.current : a.turn;
  const round = phase === "playback" ? a.rounds[playRound.current] : null;
  const question = round?.q ?? a.questions[Math.min(a.turn, a.questions.length - 1)];
  const answeredKeys = new Set(round ? ["user", ...rivals.slice(0, shown).map((r) => r.key)] : []);

  return (
    <div className="stack">
      <section className="card pad-lg stack" aria-label="Panel room" style={{ background: "radial-gradient(120% 80% at 50% 0%, var(--brand-soft), var(--panel) 60%)", gap: 24 }}>
        <div className="row spread">
          <div className="small"><b style={{ color: "var(--ink)" }}>{a.title}</b> · {a.company}{a.where ? ` · ${a.where}` : ""}</div>
          <div className="row tight" aria-label={`Question ${Math.min(curIdx + 1, a.questions.length)} of ${a.questions.length}`}>
            {a.questions.map((_, i) => <motion.span key={i} animate={{ width: i === curIdx ? 24 : 8, background: i < curIdx ? "var(--mint)" : i === curIdx ? "var(--brand)" : "var(--line-2)" }} style={{ height: 8, borderRadius: 4, display: "inline-block" }} />)}
            <Button size="sm" icon variant="ghost" onClick={() => { setSound((s) => !s); stopSpeaking(); }} aria-pressed={sound} aria-label={sound ? "Mute the panel" : "Unmute the panel"}><Icon name={sound ? "speaker" : "mute"} size={16} /></Button>
          </div>
        </div>
        <div style={{ display: "grid", justifyItems: "center", gap: 8 }}>
          <Seat c={{ key: "interviewer", name: a.interviewer.name }} speaking={speaker === "interviewer"} size={72} />
          <span className="tiny">{a.interviewer.title}</span>
          <AnimatePresence mode="wait">
            <motion.blockquote key={question?.text} initial={{ opacity: 0, y: 10, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10 }} transition={spring}
              aria-live="polite" style={{ margin: 0, maxWidth: 680, textAlign: "center", padding: "16px 20px", borderRadius: 18, background: "var(--panel)", border: "1px solid var(--line)", boxShadow: "var(--shadow-2)" }}>
              <span className="pill brand" style={{ marginBottom: 8 }}>{KIND[question?.kind] ?? (question?.kind ? (question.kind[0].toUpperCase() + question.kind.slice(1)).replaceAll("_", " ") : "Question")}</span>
              <p className="h4" style={{ fontWeight: 600 }}>{question?.text}</p>
            </motion.blockquote>
          </AnimatePresence>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8, borderTop: "1px solid var(--line)", paddingTop: 20 }}>
          {[user as ArenaCandidate, ...rivals].map((c) => (
            <div key={c.key} title={c.background ? `${c.background} · ${c.months ?? 0} months · ${(c.skills ?? []).join(", ")}` : undefined} style={{ display: "grid", justifyItems: "center", gap: 4 }}>
              <Seat c={c} speaking={speaker === c.key || (c.you === true && listening)} answered={round ? answeredKeys.has(c.key) : undefined} size={56} />
              {!c.you && <span className="tiny" style={{ textAlign: "center", lineHeight: 1.3 }}>{c.months ?? 0} mo · {(c.skills ?? []).slice(0, 2).join(", ")}</span>}
            </div>
          ))}
        </div>
      </section>

      {phase === "playback" && round ? (
        <section className="card stack" aria-live="polite" aria-label="Rival answers">
          <div className="stack" style={{ gap: 10 }}>
            <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} className="small" style={{ justifySelf: "end", maxWidth: "80%", padding: "10px 14px", borderRadius: "16px 16px 4px 16px", background: "var(--brand)", color: "#fff" }}>
              {round.answers.user}
            </motion.div>
            <AnimatePresence>
              {rivals.slice(0, shown).map((c) => (
                <motion.div key={c.key} initial={{ opacity: 0, x: -16, scale: 0.98 }} animate={{ opacity: 1, x: 0, scale: 1 }} transition={spring}
                  style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 10, alignItems: "start", maxWidth: "88%" }}>
                  <Seat c={{ key: c.key, name: c.name }} speaking={speaker === c.key} size={36} label={false} />
                  <div className="small" style={{ padding: "10px 14px", borderRadius: "16px 16px 16px 4px", background: "var(--panel-2)", border: `1px solid color-mix(in srgb, ${COLORS[c.key]} 30%, var(--line))`, color: "var(--ink-2)" }}>
                    <b style={{ color: COLORS[c.key], display: "block", fontSize: 12 }}>{c.name}</b>{round.answers[c.key]}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          <div className="row">
            <Button size="sm" onClick={() => { skipRef.current = "next"; stopSpeaking(); }}>Skip to next</Button>
            <Button size="sm" variant="ghost" onClick={() => { skipRef.current = "all"; stopSpeaking(); }}>{a.status === "answering" ? "Skip to next question" : "Skip to result"}</Button>
          </div>
        </section>
      ) : a.status === "judging" ? (
        <section className="card stack" role="status" style={{ justifyItems: "center", textAlign: "center" }}>
          <Waveform active bars={16} />
          <b className="h4">The panel is deliberating…</b>
          <p className="small">Scores are blind: the panel doesn&apos;t know which answer is yours.</p>
          <Button onClick={() => call(() => api.arenaJudge())}>Ask for the result</Button>
          {err && <p className="err" role="alert">{err}</p>}
        </section>
      ) : (
        <section className="card stack" aria-label="Answer area">
          <div className="row spread">
            <b>Your answer</b>
            <span className="tiny num" aria-hidden>{String(Math.floor(elapsed / 60)).padStart(1, "0")}:{String(elapsed % 60).padStart(2, "0")}</span>
          </div>
          {listening && <Waveform active tone="red" bars={28} />}
          <textarea className="textarea" aria-label="Your answer" value={text} onChange={(e) => { setText(e.target.value); if (!listening) spokenRef.current.spoken = spokenRef.current.spoken && !!e.target.value; }}
            placeholder={speechSupported() ? "Tap the mic and answer out loud, or type here" : "Type your answer"} disabled={phase === "sending"} />
          <div className="row">
            {speechSupported() && <Button variant={listening ? "danger" : "default"} onClick={mic} aria-pressed={listening} disabled={phase === "sending"}><Icon name="mic" />{listening ? "Stop" : "Answer by voice"}</Button>}
            <Button variant="primary" onClick={send} disabled={!text.trim() || phase === "sending"}>{phase === "sending" ? <><span className="spin" aria-hidden />Rivals are answering…</> : <><Icon name="send" />{err ? "Send again" : "Send answer"}</>}</Button>
            {err && <span className="err" role="alert">{err}</span>}
          </div>
        </section>
      )}
    </div>
  );
}
