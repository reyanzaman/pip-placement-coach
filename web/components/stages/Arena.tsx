"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, NotReadyError } from "@/lib/api";
import { spring, stagger } from "@/lib/motion";
import { friendly, usePip } from "@/lib/store";
import type { Arena, ArenaCandidate, ArenaResult, PipState } from "@/lib/types";
import { listen, speak, speechSupported, stopSpeaking } from "@/lib/voice";
import { Waveform } from "../graphics/Waveform";
import { Button } from "../ui/Button";
import { ComingOnline } from "../ui/ComingOnline";
import { useCycle, Working } from "../ui/Controls";
import { CountUp } from "../ui/CountUp";
import { Icon } from "../ui/Icon";

const COLORS: Record<string, string> = { user: "#5848e0", rival_strong: "#0e9a68", rival_peer: "#0a72c9", rival_talker: "#b06a00", interviewer: "#5a5a68" };
const FALLBACK: Record<string, { pitch: number; rate: number; voiceIndex: number }> = {
  interviewer: { pitch: 0.92, rate: 0.98, voiceIndex: 0 }, rival_strong: { pitch: 1.02, rate: 1.04, voiceIndex: 1 },
  rival_peer: { pitch: 1.1, rate: 1, voiceIndex: 2 }, rival_talker: { pitch: 0.96, rate: 1.1, voiceIndex: 3 },
};
const KIND: Record<string, string> = { behavioural: "Behavioural", technical: "Technical", situational: "Situational", why: "Motivation" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const first = (n: string) => n.trim().split(/\s+/)[0] ?? n;
type Person = { key: string; name: string; you?: boolean; voice?: string; gender?: "m" | "f"; face?: string; voice_style?: string };
type Phase = "idle" | "starting" | "sending" | "playback" | "review" | "judging";

function Seat({ c, speaking, answered, size = 64, label = true }: { c: { key: string; name: string; you?: boolean; face?: string }; speaking: boolean; answered?: boolean; size?: number; label?: boolean }) {
  const reduce = useReducedMotion();
  const color = COLORS[c.key] ?? "#5848e0";
  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 6, position: "relative", minWidth: 0 }}>
      <div style={{ position: "relative", width: size, height: size }}>
        {speaking && !reduce && (
          <motion.span aria-hidden style={{ position: "absolute", inset: 0, borderRadius: "50%", border: `3px solid ${color}` }}
            animate={{ scale: [1, 1.45], opacity: [0.8, 0] }} transition={{ duration: 1, repeat: Infinity }} />
        )}
        <motion.span animate={{ scale: speaking ? 1.08 : 1, opacity: answered === false ? 0.55 : 1 }} transition={spring}
          style={{ position: "absolute", inset: 0, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontWeight: 800, fontSize: size * 0.36,
            background: `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${color} 60%, white), ${color})`, boxShadow: speaking ? `0 0 0 4px color-mix(in srgb, ${color} 30%, transparent), var(--shadow-2)` : "var(--shadow-1)" }}>
          {c.face ? <img src={c.face} alt="" draggable={false} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} /> : c.name.trim()[0]?.toUpperCase()}
        </motion.span>
        {answered && <span aria-label="answered" style={{ position: "absolute", right: -2, bottom: -2, width: 20, height: 20, borderRadius: "50%", background: "var(--mint)", color: "#fff", display: "grid", placeItems: "center", border: "2px solid var(--panel)" }}><Icon name="check" size={12} /></span>}
      </div>
      {label && <b style={{ fontSize: 13, textAlign: "center", lineHeight: 1.2, overflowWrap: "anywhere" }}>{c.you && c.name !== "You" ? `${c.name} (you)` : c.name}</b>}
    </div>
  );
}

function Result({ a, onAgain, onApply, busy }: { a: Arena; onAgain: () => void; onApply: () => void; busy: boolean }) {
  const r = a.result as ArenaResult;
  const board = [...r.board].sort((x, y) => y.total - x.total);
  const winner = board[0];
  const user = board.find((b) => b.you);
  const deliveries = a.rounds.map((x) => x.delivery).filter(Boolean) as NonNullable<Arena["rounds"][number]["delivery"]>[];
  const spoken = deliveries.filter((d) => d.spoken && d.wpm);
  const wpm = spoken.length ? Math.round(spoken.reduce((s, d) => s + d.wpm, 0) / spoken.length) : null;
  const fillers = deliveries.reduce((s, d) => s + (d.fillers || 0), 0);
  const words = deliveries.reduce((s, d) => s + (d.words || 0), 0);
  const vsYou = r.why.find((w) => w.you);
  return (
    <div className="stack-lg">
      <motion.section className="card pad-lg" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={spring}
        style={{ textAlign: "center", display: "grid", justifyItems: "center", gap: 12, background: r.you_won ? "linear-gradient(180deg, var(--mint-soft), var(--panel))" : "linear-gradient(180deg, var(--brand-soft), var(--panel))" }}>
        <motion.svg width="56" height="40" viewBox="0 0 56 40" initial={{ y: -30, opacity: 0, rotate: -12 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5, duration: 0.8, delay: 0.3 }} aria-hidden>
          <path d="M4 34 L8 8 L20 20 L28 4 L36 20 L48 8 L52 34 Z" fill="#f5b301" stroke="#b07d00" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="28" cy="4" r="3" fill="#fff3c4" /><circle cx="8" cy="8" r="3" fill="#fff3c4" /><circle cx="48" cy="8" r="3" fill="#fff3c4" />
        </motion.svg>
        <Seat c={{ key: winner?.key ?? "user", name: winner?.name ?? r.winner, you: winner?.you, face: a.candidates.find((c) => c.key === winner?.key)?.face }} speaking={false} size={84} />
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

      {user && (
        <section className="card pad-lg stack" aria-labelledby="fb-h">
          <h3 id="fb-h" className="h4">Your feedback</h3>
          <div className="grid-2" style={{ alignItems: "start" }}>
            <div className="stack" style={{ gap: 10 }}>
              <span className="label">Answer by answer</span>
              <ol className="ar-notes">
                {a.rounds.map((rd, i) => (
                  <li key={i}><span className="tiny">{KIND[rd.q.kind] ?? "Question"} · Q{i + 1}</span><b className="small" style={{ color: "var(--ink)" }}>{rd.q.text}</b>
                    <span className="small">{user.notes?.[i] || "No note from the panel for this answer."}</span></li>
                ))}
              </ol>
            </div>
            <div className="stack" style={{ gap: 12 }}>
              <span className="label">Do this next time</span>
              {user.tips?.length ? <ol className="ar-tips">{user.tips.map((t) => <li key={t}>{t}</li>)}</ol> : <p className="small">The panel gave no extra tips.</p>}
              <div className="small"><span className="pill have">+</span> {user.strength || "—"}</div>
              <div className="small"><span className="pill miss">−</span> {user.weakness || "—"}</div>
              {!r.you_won && winner && (
                <div className="ar-callout">
                  <b className="small" style={{ color: "var(--ink)" }}>What {first(winner.name)} did better</b>
                  <p className="small">{winner.strength}</p>
                  {vsYou && vsYou.edges.length > 0 && <p className="tiny">Ahead of you by {vsYou.margin} points · {vsYou.edges.join(" · ")}</p>}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <div className="grid-2" style={{ alignItems: "start" }}>
        <section className="card stack" aria-labelledby="why-h">
          <h3 id="why-h" className="card-title">Why {r.winner} was chosen</h3>
          {r.why.map((w) => (
            <div key={w.vs} className="stack" style={{ gap: 4, padding: 12, borderRadius: 12, background: w.you ? "var(--brand-soft)" : "var(--panel-2)" }}>
              <b className="small" style={{ color: "var(--ink)" }}>vs {w.you ? "you" : w.vs} · ahead by <span className="num">{w.margin}</span> points</b>
              {w.edges.length ? <ul style={{ margin: 0, paddingLeft: 18 }} className="small">{w.edges.map((e) => <li key={e}>{e}</li>)}</ul> : <span className="small">Level on every criterion; the weighted total decided it.</span>}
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
              <p className="tiny">{wpm ? "130–160 words a minute sounds calm and clear." : "Answer by voice next time to get pace feedback."}</p>
            </section>
          )}
          <section className="card stack" aria-labelledby="sw-h">
            <h3 id="sw-h" className="card-title">The rivals</h3>
            {board.filter((b) => !b.you).map((b) => (
              <div key={b.key} className="small" style={{ display: "grid", gap: 2 }}>
                <b style={{ color: "var(--ink)" }}>{b.name}</b>
                <span><span className="pill have">+</span> {b.strength}</span>
                <span><span className="pill miss">−</span> {b.weakness}</span>
              </div>
            ))}
          </section>
        </div>
      </div>
      <div className="row">
        <Button variant="primary" size="lg" onClick={onAgain} disabled={busy}>{busy ? <Working label="Seating a new panel…" /> : <><Icon name="play" />Practise again</>}</Button>
        <Button size="lg" onClick={onApply}>Back to Apply<Icon name="arrow" /></Button>
      </div>
    </div>
  );
}

/** Competitive interview: the user and three AI rivals face one panel; code picks the winner. */
export function ArenaPanel({ jobId }: { jobId: string }) {
  const { state, setState, go, setMood } = usePip();
  const a = state?.arena && state.arena.job_id === jobId ? state.arena : null;
  const [phase, setPhase] = useState<Phase>("idle");
  const [err, setErr] = useState("");
  const [retrying, setRetrying] = useState("");
  const [off, setOff] = useState(false);
  const [text, setText] = useState("");
  const [sound, setSound] = useState(true);
  const [listening, setListening] = useState(false);
  const [speaker, setSpeaker] = useState<string | null>(null);
  const [review, setReview] = useState(-1); // round shown in playback/review
  const [shown, setShown] = useState(0); // rivals revealed in the current playback
  const [probeAt, setProbeAt] = useState(-1); // rival index whose interviewer follow-up is showing
  const [elapsed, setElapsed] = useState(0);
  const [probe, setProbe] = useState(""); // the interviewer cut in on the user's answer
  const [asking, setAsking] = useState<{ key: string; text: string; busy: boolean } | null>(null);
  const [reply, setReply] = useState({ text: "", busy: false });
  const spokenRef = useRef<{ t0: number; secs: number | null; spoken: boolean }>({ t0: 0, secs: null, spoken: false });
  const stopRef = useRef<() => void>(() => {});
  const cut = useRef<() => void>(() => {}); // ends whatever line is being spoken, right now
  const skip = useRef<"none" | "one" | "all">("none");
  const runId = useRef(0); // a new playback (or unmount) invalidates the old loop
  const soundRef = useRef(sound);
  const alive = useRef(true);
  useEffect(() => { soundRef.current = sound; }, [sound]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; runId.current++; cut.current(); stopSpeaking(); stopRef.current(); }; }, []);

  const rivals = useMemo(() => (a?.candidates ?? []).filter((c) => !c.you), [a]);
  const user = a?.candidates.find((c) => c.you) ?? { key: "user", name: "You", you: true };

  /** Calls the server; a busy AI (503/502/network) is retried three times with a visible label before asking the user. */
  const call = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    setErr("");
    for (let i = 0; ; i++) {
      try { const r = await fn(); setRetrying(""); return r; }
      catch (e) {
        const busy = (e instanceof ApiError && [502, 503, 504, 429].includes(e.status)) || e instanceof TypeError;
        if (busy && i < 3 && alive.current) { setRetrying(`AI is busy, retrying (${i + 1} of 3)…`); await wait(2500 * (i + 1)); continue; }
        setRetrying("");
        if (e instanceof NotReadyError) setOff(true);
        else setErr(busy ? "The AI is still busy. Nothing is lost: press the button again in a moment." : friendly(e));
        return null;
      }
    }
  }, []);
  const save = useCallback((s: PipState | null) => { if (s && alive.current) setState(s); return s; }, [setState]);

  const say = useCallback((p: Person, line: string) => new Promise<void>((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fin = () => { if (done) return; done = true; clearTimeout(timer); if (alive.current) { setSpeaker(null); setMood("idle"); } resolve(); };
    cut.current(); // never two voices at once
    cut.current = () => { stopSpeaking(); fin(); };
    if (!alive.current || !line.trim()) { fin(); return; }
    setSpeaker(p.key);
    if (soundRef.current) { setMood("speaking"); speak(line, undefined, { voice: p.voice, style: p.voice_style, gender: p.gender, ...FALLBACK[p.key] }).then(fin, fin); }
    else timer = setTimeout(fin, Math.min(6000, 900 + line.length * 22));
  }), [setMood]);
  const interviewer: Person = useMemo(() => ({ key: "interviewer", name: a?.interviewer.name ?? "Interviewer", voice: a?.interviewer.voice || "Achird", gender: a?.interviewer.gender, face: a?.interviewer.face, voice_style: a?.interviewer.voice_style }), [a?.interviewer]);

  // Ask the current question aloud whenever a new one appears.
  const asked = useRef("");
  const q = a && a.status === "answering" && phase === "idle" ? a.questions[a.turn] : null;
  useEffect(() => {
    if (!a || !q || asked.current === `${a.job_id}-${a.turn}-${a.questions.length}`) return;
    asked.current = `${a.job_id}-${a.turn}-${a.questions.length}`;
    setElapsed(0); setProbe("");
    void say(interviewer, q.text);
  }, [a, q, say, interviewer]);
  useEffect(() => {
    if (!q) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [q]);

  const playback = useCallback(async (arena: Arena, idx: number) => {
    const my = ++runId.current;
    const round = arena.rounds[idx];
    if (!round) return;
    const rv = arena.candidates.filter((c) => !c.you) as Person[];
    const iv: Person = { key: "interviewer", name: arena.interviewer.name, voice: arena.interviewer.voice, gender: arena.interviewer.gender };
    skip.current = "none";
    setReview(idx); setShown(0); setProbeAt(-1); setAsking(null); setPhase("playback");
    const live = () => my === runId.current && skip.current !== "all";
    for (let i = 0; i < rv.length && live(); i++) {
      skip.current = "none";
      setShown(i + 1);
      await say(rv[i], round.answers[rv[i].key] ?? "");
      const p = round.probes?.[rv[i].key];
      if (p && live() && skip.current === "none") {
        setProbeAt(i);
        await say(iv, p.q);
        if (live() && skip.current === "none") await say(rv[i], p.a);
      }
    }
    if (my !== runId.current) return;
    skip.current = "none";
    setShown(99); setProbeAt(99); setPhase("review");
  }, [say]);

  const skipOne = () => { skip.current = "one"; cut.current(); };
  const skipAll = () => { skip.current = "all"; cut.current(); };

  const start = async () => {
    runId.current++; cut.current(); stopSpeaking();
    setPhase("starting"); asked.current = ""; setReview(-1); setText(""); setProbe("");
    save(await call(() => api.arenaStart(jobId)));
    setPhase("idle");
  };

  const judge = useCallback(async () => {
    runId.current++; cut.current();
    setPhase("judging");
    save(await call(() => api.arenaJudge()));
    setPhase("idle");
  }, [call, save]);

  const send = async () => {
    const ans = text.trim();
    if (!ans || !a || phase === "sending") return;
    if (listening) stopRef.current();
    cut.current();
    const idx = a.turn;
    const meta = spokenRef.current;
    setPhase("sending");
    const s = await call(() => api.arenaAnswer(ans, meta.spoken ? meta.secs : null, meta.spoken, !!probe));
    if (!s?.arena) { setPhase("idle"); return; } // busy: the typed answer stays in the box
    save(s);
    if (s.probe) { // the interviewer cuts in: keep the answer, let the user add to it
      setPhase("idle"); setProbe(s.probe);
      void say(interviewer, s.probe);
      return;
    }
    setText(""); setProbe(""); spokenRef.current = { t0: 0, secs: null, spoken: false };
    if (s.finished) { setPhase("idle"); return; } // the server already moved on: its state decides the screen
    await playback(s.arena, idx);
  };

  const mic = () => {
    if (listening) { stopRef.current(); return; }
    cut.current();
    setListening(true); setMood("listening");
    const base = text ? text.trim() + " " : "";
    spokenRef.current = { t0: performance.now(), secs: null, spoken: true };
    stopRef.current = listen((t, fin) => {
      setText(base + t);
      if (fin) spokenRef.current.secs = Math.round((performance.now() - spokenRef.current.t0) / 100) / 10;
    }, (e) => { setListening(false); setMood("idle"); if (e) setErr(e); });
  };

  const askRival = async () => {
    if (!asking || asking.busy || !a) return;
    const c = rivals.find((r) => r.key === asking.key) as Person | undefined;
    const question = asking.text.trim();
    if (!c || question.length < 5) { setErr("Ask a full question (a few words)."); return; }
    setAsking({ ...asking, busy: true });
    const s = save(await call(() => api.arenaAsk(c.key, question)));
    if (!s?.arena) { setAsking((x) => x && { ...x, busy: false }); return; }
    setAsking(null);
    const ex = s.arena.rounds[s.arena.rounds.length - 1]?.asks?.find((x) => x.to === c.key);
    if (ex) void say(c, ex.a);
  };

  const sendReply = async (declined: boolean) => {
    if (reply.busy) return;
    setReply((r) => ({ ...r, busy: true }));
    const s = save(await call(() => api.arenaReply(declined ? "" : reply.text)));
    setReply(s ? { text: "", busy: false } : (r) => ({ ...r, busy: false }));
  };

  // A rival's question for the user is written in the background: poll until it is ready (or quietly gone).
  const cur = review >= 0 ? a?.rounds[review] : undefined;
  const ch = phase === "review" ? cur?.challenge : undefined;
  const chFrom = ch ? (rivals.find((r) => r.key === ch.from) as Person | undefined) : undefined;
  useEffect(() => {
    if (ch?.status !== "running") return;
    let n = 0;
    const t = setInterval(async () => {
      n++;
      try { const g = await api.arenaGet(); const c2 = g.arena?.rounds[review]?.challenge; if (c2 && c2.status !== "running" && state) setState({ ...state, arena: g.arena }); }
      catch { /* keep polling a little longer */ }
      if (n > 20) clearInterval(t);
    }, 1500);
    return () => clearInterval(t);
  }, [ch?.status, review, state, setState]);
  const spokeCh = useRef("");
  useEffect(() => {
    if (ch?.status === "ready" && ch.a == null && chFrom && spokeCh.current !== ch.q) { spokeCh.current = ch.q; void say(chFrom, ch.q); }
  }, [ch, chFrom, say]);

  // Reloaded or came back while the panel was deciding: ask for the verdict (auto-retries), never a dead end.
  const autoJudged = useRef(false);
  useEffect(() => {
    if (a?.status !== "judging" || phase !== "idle" || review >= 0 || autoJudged.current) return;
    autoJudged.current = true;
    void judge();
  }, [a?.status, phase, review, judge]);

  const sendLabel = useCycle(["Sending your answer…", "Rivals are finishing their answers…", "Almost there…"], phase === "sending", 2600);
  const judgeLabel = useCycle(["Reading all four transcripts…", "Scoring each answer blind…", "Weighing follow-ups and questions…", "Adding up the totals…"], phase === "judging", 3500);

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
        <p className="sub" style={{ maxWidth: 560 }}>You and three AI rivals with similar profiles answer the same four questions from a strict interviewer. You can question the rivals after they answer. A blind panel scores everyone, and code picks the winner.</p>
        <p className="tiny">4 questions · about 16 minutes · answering by voice is recommended</p>
        <Button variant="primary" size="lg" onClick={start} disabled={phase === "starting"}>{phase === "starting" ? <Working label={retrying || "Seating the panel…"} /> : <><Icon name="play" />Enter the panel room</>}</Button>
        {err && <p className="err" role="alert">{err}</p>}
      </div>
    );
  }
  if (a.status === "done" && a.result && phase !== "playback" && phase !== "review") {
    return <Result a={a} onAgain={start} onApply={() => go("apply")} busy={phase === "starting"} />;
  }

  const inRound = (phase === "playback" || phase === "review") && !!cur;
  const curIdx = inRound ? review : Math.min(a.turn, a.questions.length - 1);
  const question = inRound ? cur!.q : a.questions[curIdx];
  const answeredKeys = new Set(inRound ? ["user", ...rivals.slice(0, shown).map((r) => r.key)] : []);
  const total = a.questions.length;
  const left = Math.max(1, Math.ceil(((a.est_minutes ?? total * 4) * (total - curIdx)) / total));
  const asksLeft = a.asks_left ?? 0;
  const pendingCh = ch && (ch.status === "running" || (ch.status === "ready" && ch.a == null));
  const last = a.status !== "answering";

  return (
    <div className="stack">
      <section className="card pad-lg stack" aria-label="Panel room" style={{ background: "radial-gradient(120% 80% at 50% 0%, var(--brand-soft), var(--panel) 60%)", gap: 24 }}>
        <div className="row spread" style={{ alignItems: "center" }}>
          <div className="small" style={{ minWidth: 0 }}><b style={{ color: "var(--ink)" }}>{a.title}</b> · {a.company}{a.where ? ` · ${a.where}` : ""}</div>
          <div className="row tight" style={{ alignItems: "center" }}>
            <span className="tiny num" aria-live="polite">Question {curIdx + 1} of {total} · ~{left} min left</span>
            <span className="row tight" aria-hidden>
              {a.questions.map((_, i) => <motion.span key={i} animate={{ width: i === curIdx ? 24 : 8, background: i < curIdx ? "var(--mint)" : i === curIdx ? "var(--brand)" : "var(--line-2)" }} style={{ height: 8, borderRadius: 4, display: "inline-block" }} />)}
            </span>
            <Button size="sm" icon variant="ghost" onClick={() => { setSound((s) => !s); cut.current(); }} aria-pressed={sound} aria-label={sound ? "Mute the panel" : "Unmute the panel"}><Icon name={sound ? "speaker" : "mute"} size={16} /></Button>
          </div>
        </div>
        <div style={{ display: "grid", justifyItems: "center", gap: 8 }}>
          <Seat c={{ key: "interviewer", name: a.interviewer.name, face: a.interviewer.face }} speaking={speaker === "interviewer"} size={72} />
          <span className="tiny">{a.interviewer.title} · interviewer</span>
          <AnimatePresence mode="wait">
            <motion.blockquote key={question?.text} initial={{ opacity: 0, y: 10, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10 }} transition={spring}
              aria-live="polite" className="ar-question">
              <span className="pill brand" style={{ marginBottom: 8 }}>{KIND[question?.kind] ?? "Question"}</span>
              <p className="h4" style={{ fontWeight: 600 }}>{question?.text}</p>
            </motion.blockquote>
          </AnimatePresence>
        </div>
        <div className="ar-seats">
          {[user as ArenaCandidate, ...rivals].map((c) => (
            <div key={c.key} title={c.background ? `${c.background} · ${c.months ?? 0} months · ${(c.skills ?? []).join(", ")}` : undefined} style={{ display: "grid", justifyItems: "center", gap: 4, minWidth: 0 }}>
              <Seat c={c} speaking={speaker === c.key || (c.you === true && listening)} answered={inRound ? answeredKeys.has(c.key) : undefined} size={56} />
              <span className="tiny" style={{ textAlign: "center", lineHeight: 1.3 }}>
                {c.persona?.vibe ? `${c.persona.vibe} · ` : ""}{c.months ?? 0} mo · {(c.skills ?? []).slice(0, 2).join(", ") || "your skills"}
              </span>
            </div>
          ))}
        </div>
      </section>

      {inRound ? (
        <section className="card stack" aria-live="polite" aria-label="This round's answers">
          <div className="stack" style={{ gap: 10 }}>
            {cur!.probes?.user && <div className="ar-cut"><b>{first(a.interviewer.name)} cut in:</b> {cur!.probes.user.q}</div>}
            <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} className="ar-bubble me">{cur!.answers.user}</motion.div>
            {cur!.challenge?.a != null && chFrom && (
              <div className="ar-thread"><span className="ar-cut"><b>{first(chFrom.name)} asked you:</b> {cur!.challenge.q}</span><div className="ar-bubble me">{cur!.challenge.a}</div></div>
            )}
            <AnimatePresence>
              {rivals.slice(0, shown).map((c, i) => {
                const p = cur!.probes?.[c.key];
                const ex = cur!.asks?.find((x) => x.to === c.key);
                const canAsk = phase === "review" && !ex && asksLeft > 0 && !pendingCh;
                return (
                  <motion.div key={c.key} initial={{ opacity: 0, x: -16, scale: 0.98 }} animate={{ opacity: 1, x: 0, scale: 1 }} transition={spring} className="ar-rival">
                    <Seat c={{ key: c.key, name: c.name, face: c.face }} speaking={speaker === c.key} size={36} label={false} />
                    <div className="stack" style={{ gap: 6, minWidth: 0 }}>
                      <div className="ar-bubble" style={{ borderColor: `color-mix(in srgb, ${COLORS[c.key]} 35%, var(--line))` }}>
                        <b style={{ color: COLORS[c.key], display: "block", fontSize: 12 }}>{c.name}{c.persona?.vibe ? <span className="tiny"> · {c.persona.vibe}</span> : null}</b>{cur!.answers[c.key]}
                      </div>
                      {p && probeAt >= i && (
                        <div className="ar-thread">
                          <span className="ar-cut"><b>{first(a.interviewer.name)} cut in:</b> {p.q}</span>
                          <div className="ar-bubble">{p.a}</div>
                        </div>
                      )}
                      {ex && (
                        <div className="ar-thread">
                          <div className="ar-bubble me small">You asked: {ex.q}</div>
                          <div className="ar-bubble">{ex.a}</div>
                        </div>
                      )}
                      {asking?.key === c.key ? (
                        <form className="ar-ask" onSubmit={(e) => { e.preventDefault(); void askRival(); }}>
                          <label className="sr-only" htmlFor={`ask-${c.key}`}>Your question for {c.name}</label>
                          <input id={`ask-${c.key}`} className="input" autoFocus maxLength={300} value={asking.text} disabled={asking.busy}
                            placeholder={`Ask ${first(c.name)} one short question`} onChange={(e) => setAsking({ ...asking, text: e.target.value })} />
                          <Button size="sm" variant="primary" type="submit" disabled={asking.busy || asking.text.trim().length < 5}>{asking.busy ? <Working label={retrying || `${first(c.name)} is thinking…`} /> : "Ask"}</Button>
                          <Button size="sm" variant="ghost" onClick={() => setAsking(null)} disabled={asking.busy}>Cancel</Button>
                        </form>
                      ) : canAsk && !asking ? (
                        <Button size="sm" variant="ghost" className="ar-askbtn" onClick={() => { cut.current(); setErr(""); setAsking({ key: c.key, text: "", busy: false }); }}>
                          <Icon name="chat" size={14} />Ask {first(c.name)} a question
                        </Button>
                      ) : null}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
            {ch && chFrom && ch.status === "running" && <div className="ar-cut"><Working label={`${first(chFrom.name)} raises a hand…`} /></div>}
            {ch && chFrom && ch.status === "ready" && ch.a == null && (
              <motion.form initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="ar-challenge" onSubmit={(e) => { e.preventDefault(); void sendReply(false); }}>
                <b>{chFrom.name} turns to you:</b>
                <p className="small" style={{ color: "var(--ink)" }}>&ldquo;{ch.q}&rdquo;</p>
                <label className="sr-only" htmlFor="ch-reply">Your reply to {chFrom.name}</label>
                <textarea id="ch-reply" className="textarea" rows={3} maxLength={800} value={reply.text} disabled={reply.busy} onChange={(e) => setReply({ ...reply, text: e.target.value })} placeholder="Reply calmly. The panel hears this too." />
                <div className="row">
                  <Button size="sm" variant="primary" type="submit" disabled={reply.busy || reply.text.trim().split(/\s+/).length < 2}>{reply.busy ? <Working label={retrying || "Sending…"} /> : "Reply"}</Button>
                  <Button size="sm" variant="ghost" onClick={() => sendReply(true)} disabled={reply.busy}>Decline to answer</Button>
                </div>
              </motion.form>
            )}
          </div>
          <div className="row" style={{ alignItems: "center" }}>
            {phase === "playback" ? (
              <>
                <Button size="sm" onClick={skipOne}><Icon name="arrow" size={14} />Skip this answer</Button>
                <Button size="sm" variant="ghost" onClick={skipAll}>Skip to the end of the round</Button>
              </>
            ) : (
              <>
                <Button variant="primary" disabled={!!pendingCh || !!asking?.busy} onClick={() => { cut.current(); setAsking(null); setReview(-1); if (last) void judge(); else setPhase("idle"); }}>
                  {last ? <>See the panel&apos;s verdict<Icon name="arrow" /></> : <>Next question<Icon name="arrow" /></>}
                </Button>
                <span className="tiny">{pendingCh ? "Answer the question first, or decline it." : asksLeft > 0 ? `You can question each rival once a round · ${asksLeft} question${asksLeft === 1 ? "" : "s"} left` : "No questions left for the rivals."}</span>
              </>
            )}
          </div>
          {err && <p className="err" role="alert">{err}</p>}
        </section>
      ) : phase === "judging" || a.status === "judging" ? (
        <section className="card stack" role="status" style={{ justifyItems: "center", textAlign: "center" }}>
          <Waveform active={phase === "judging"} bars={16} />
          <b className="h4">{phase === "judging" ? "The panel is deliberating…" : "The panel is ready to decide"}</b>
          {phase === "judging" ? <Working label={retrying || judgeLabel} /> : null}
          <p className="small">Scores are blind: the panel doesn&apos;t know which answer is yours.</p>
          {phase !== "judging" && <Button variant="primary" onClick={judge}>Get the result</Button>}
          {err && <p className="err" role="alert">{err}</p>}
        </section>
      ) : (
        <section className="card stack" aria-label="Answer area">
          <div className="row spread">
            <b>Your answer</b>
            <span className="tiny num" aria-hidden>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</span>
          </div>
          <AnimatePresence>
            {probe && (
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="ar-cut" role="status">
                <b>{first(a.interviewer.name)} cuts in:</b> {probe} <span className="tiny">Add to your answer, then send it.</span>
              </motion.div>
            )}
          </AnimatePresence>
          {listening && <Waveform active tone="red" bars={28} />}
          <textarea className="textarea" aria-label="Your answer" value={text} onChange={(e) => { setText(e.target.value); if (!listening) spokenRef.current.spoken = spokenRef.current.spoken && !!e.target.value; }}
            placeholder={speechSupported() ? "Tap the mic and answer out loud, or type here" : "Type your answer"} disabled={phase === "sending"} />
          <div className="row" style={{ alignItems: "center" }}>
            {speechSupported() && (
              <Button variant={listening ? "danger" : "default"} onClick={mic} aria-pressed={listening} disabled={phase === "sending"}>
                <Icon name="mic" />{listening ? "Stop" : "Answer by voice"}{!listening && <span className="rec-badge">Recommended</span>}
              </Button>
            )}
            <Button variant="primary" onClick={send} disabled={!text.trim() || phase === "sending"}>{phase === "sending" ? <Working label={retrying || sendLabel} /> : <><Icon name="send" />{err ? "Send again" : "Send answer"}</>}</Button>
            {speaker === "interviewer" && <Button size="sm" variant="ghost" onClick={() => cut.current()}>Skip the reading</Button>}
          </div>
          {err && <p className="err" role="alert">{err}</p>}
        </section>
      )}
    </div>
  );
}
