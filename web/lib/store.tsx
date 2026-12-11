"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, asState, NotReadyError, SessionExpiredError, sid } from "./api";
import type { PipState, Stage } from "./types";

export type Mood = "idle" | "thinking" | "listening" | "speaking";

interface Ctx {
  sid: string;
  state: PipState | null;
  error: string;
  setError: (e: string) => void;
  mood: Mood;
  setMood: (m: Mood) => void;
  /** Run an action; if it returns state, render it. Errors become a toast; NotReady becomes a "coming online" flag. */
  act: <T>(fn: () => Promise<T>, opts?: { quiet?: boolean }) => Promise<T | undefined>;
  refresh: () => Promise<void>;
  go: (s: Stage) => void;
  setState: (s: PipState) => void;
  notReady: Set<string>;
  pending: boolean;
  /** Ask Pip's chat to do something (set by the chat panel). */
  ask: (text: string, opts?: { open?: boolean; voice?: boolean }) => void;
  setAsk: (fn: (text: string, opts?: { open?: boolean; voice?: boolean }) => void) => void;
}

const C = createContext<Ctx | null>(null);
export const usePip = () => {
  const c = useContext(C);
  if (!c) throw new Error("usePip outside PipProvider");
  return c;
};

export function PipProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState("");
  const [state, setState] = useState<PipState | null>(null);
  const [error, setError] = useState("");
  const [mood, setMood] = useState<Mood>("idle");
  const [pending, setPending] = useState(0);
  const [notReady, setNotReady] = useState<Set<string>>(new Set());
  const askRef = useRef<(t: string, o?: { open?: boolean; voice?: boolean }) => void>(() => {});

  const boot = useCallback(async () => {
    let s = sid.get();
    try {
      if (!s) s = await api.newSession();
      setId(s);
      setState(await api.state());
    } catch (e) {
      if (e instanceof SessionExpiredError) {
        sid.clear();
        const n = await api.newSession();
        setId(n);
        setState(await api.state());
      } else setError(e instanceof Error ? e.message : "Pip's server is not reachable");
    }
  }, []);

  useEffect(() => { void boot(); }, [boot]);

  const refresh = useCallback(async () => {
    try { setState(await api.state()); }
    catch (e) { if (e instanceof SessionExpiredError) { sid.clear(); await boot(); } }
  }, [boot]);

  const act = useCallback(async <T,>(fn: () => Promise<T>, opts?: { quiet?: boolean }) => {
    setPending((n) => n + 1);
    if (!opts?.quiet) setMood("thinking");
    setError("");
    try {
      const r = await fn();
      const s = asState(r);
      if (s) setState(s);
      return r;
    } catch (e) {
      if (e instanceof NotReadyError) setNotReady((p) => new Set(p).add(e.route));
      else if (e instanceof SessionExpiredError) { sid.clear(); await boot(); setError("Your session expired, so Pip started a fresh one."); }
      else setError(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setPending((n) => n - 1);
      if (!opts?.quiet) setMood("idle");
    }
  }, [boot]);

  // Poll while Pip works in the background (search, course, auto-fill).
  const live = !!state && (state.busy || state.course?.status === "running" || state.course?.status === "queued" ||
    Object.values(state.applications ?? {}).some((a) => a.status === "filling"));
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void refresh(), 1000);
    return () => clearInterval(t);
  }, [live, refresh]);

  const go = useCallback((s: Stage) => {
    setState((p) => (p ? { ...p, stage: s } : p)); // optimistic, the server confirms
    void act(() => api.stage(s), { quiet: true });
  }, [act]);

  const value = useMemo<Ctx>(() => ({
    sid: id, state, error, setError, mood: live && mood === "idle" ? "thinking" : mood, setMood, act, refresh, go, setState,
    notReady, pending: pending > 0,
    ask: (t, o) => askRef.current(t, o),
    setAsk: (fn) => { askRef.current = fn; },
  }), [id, state, error, mood, live, act, refresh, go, notReady, pending]);

  return <C.Provider value={value}>{children}</C.Provider>;
}
