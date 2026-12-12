// Voice in (Web Speech API, Chrome/Edge) and out (Pip's /api/tts, falling back to the device voice).
import { api } from "./api";

type Rec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

export function speechSupported() {
  return typeof window !== "undefined" && !!((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition);
}

/** Listen once; calls onText with the interim/final transcript. Returns a stop function. */
export function listen(onText: (t: string, final: boolean) => void, onEnd: (err?: string) => void): () => void {
  const W = window as unknown as Record<string, new () => Rec>;
  const Ctor = W.SpeechRecognition || W.webkitSpeechRecognition;
  if (!Ctor) { onEnd("Voice input needs Chrome or Edge"); return () => {}; }
  const r = new Ctor();
  r.lang = "en-MY"; r.interimResults = true; r.continuous = false;
  r.onresult = (e) => {
    let t = "", fin = false;
    for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; fin = fin || e.results[i].isFinal; }
    onText(t, fin);
  };
  r.onerror = (e) => onEnd(e.error === "not-allowed" ? "Microphone permission was denied" : e.error);
  r.onend = () => onEnd();
  r.start();
  return () => r.stop();
}

let current: HTMLAudioElement | null = null;
let settle: (() => void) | null = null; // resolves the in-flight speak() when stopped
export function stopSpeaking() {
  token++;
  settle?.(); settle = null;
  const c = current; current = null; c?.pause();
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  talk(false);
}

// ---- who is talking, and how loud (drives the call tiles' speaking rings) ----
type Speaker = { voice?: string; style?: string; gender?: "m" | "f" };
let fallbackSpeaker: Speaker | null = null;
/** The voice used when speak() is called without one (the one-to-one interviewer while their call is open). */
export function setDefaultSpeaker(s: Speaker | null) { fallbackSpeaker = s; }

let talking = false;
const subs = new Set<(on: boolean) => void>();
function talk(on: boolean) { if (on !== talking) { talking = on; subs.forEach((f) => f(on)); } }
/** Subscribe to "a voice is playing" changes; returns the unsubscribe. */
export function onTalking(f: (on: boolean) => void) { subs.add(f); return () => { subs.delete(f); }; }

let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let buf: Uint8Array<ArrayBuffer> | null = null;
let synthetic = false; // the device voice can't be measured: the level is simulated
/** Route a TTS clip through an AnalyserNode so the page can show its real loudness. Only when the audio context is
 *  running: a suspended context would silence the clip. */
async function measure(a: HTMLAudioElement) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state !== "running") await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 150))]);
    if (ctx.state !== "running") return;
    if (!analyser) { analyser = ctx.createAnalyser(); analyser.fftSize = 512; analyser.smoothingTimeConstant = 0.6; analyser.connect(ctx.destination); buf = new Uint8Array(analyser.fftSize); }
    ctx.createMediaElementSource(a).connect(analyser);
  } catch { /* no analyser: the ring just glows steadily */ }
}
/** Loudness of whatever is speaking now, 0..1. */
export function audioLevel(): number {
  if (!talking) return 0;
  if (synthetic || !analyser || !buf) return 0.35 + 0.3 * Math.abs(Math.sin(performance.now() / 140)) * Math.random();
  analyser.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
  return Math.min(1, Math.sqrt(sum / buf.length) * 4);
}

let token = 0;
const FEMALE = /female|zira|susan|hazel|samantha|karen|victoria|moira|tessa|fiona|aria|jenny|libby|sonia|natasha|heera|neerja|yasmin|clara|emma|ava|serena/i;
const MALE = /\bmale|david|mark|george|daniel|alex|guy|ryan|ravi|james|thomas|fred|oliver|william|prabhat|wayne|brian|christopher|eric|roger/i;
/** Speak text; resolves when finished or stopped. `voice` is a Gemini voice name for /api/tts and `style` a free-text
 *  speaking instruction ("soft, hesitant"); pitch/rate/voiceIndex vary the device-voice fallback so speakers differ. */
export async function speak(text: string, onStart?: () => void, o: { voice?: string; style?: string; pitch?: number; rate?: number; voiceIndex?: number; gender?: "m" | "f" } = {}): Promise<void> {
  stopSpeaking();
  const mine = ++token;
  if (!o.voice && fallbackSpeaker) o = { ...fallbackSpeaker, ...o, voice: fallbackSpeaker.voice };
  const clean = text.replace(/[*_#`>]/g, "").slice(0, 600);
  if (!clean.trim()) return;
  let blob: Blob | null = null;
  try { blob = await api.tts(clean, o.voice ?? "", o.style ?? ""); } catch { blob = null; }
  if (mine !== token) return;
  if (blob) {
    const a = new Audio(URL.createObjectURL(blob));
    current = a;
    await measure(a);
    if (mine !== token) return;
    synthetic = !analyser;
    await new Promise<void>((ok) => {
      settle = ok;
      const end = () => { URL.revokeObjectURL(a.src); ok(); };
      a.onended = end; a.onerror = end; a.onpause = end;
      a.onplaying = () => { if (mine === token) { talk(true); onStart?.(); } };
      a.play().catch(end);
    });
    if (mine === token) talk(false);
    return;
  }
  if (typeof speechSynthesis === "undefined") return;
  await new Promise<void>((ok) => {
    settle = ok;
    setTimeout(ok, 4000 + clean.length * 90); // some engines never fire onend
    const u = new SpeechSynthesisUtterance(clean);
    const all = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
    const fem = (v: SpeechSynthesisVoice) => FEMALE.test(v.name);
    // Device voices rarely say their gender in a field, so match it from well-known names.
    const en = o.gender ? all.filter((v) => (o.gender === "f" ? fem(v) : !fem(v) && MALE.test(v.name))) : all;
    const pick = en.length ? en : all;
    if ((o.voiceIndex != null || o.gender) && pick.length) u.voice = pick[(o.voiceIndex ?? 0) % pick.length];
    u.pitch = o.pitch ?? 1; u.rate = o.rate ?? 1;
    u.onstart = () => { synthetic = true; talk(true); onStart?.(); }; u.onend = () => ok(); u.onerror = () => ok();
    speechSynthesis.speak(u);
  });
  if (mine === token) talk(false);
}
