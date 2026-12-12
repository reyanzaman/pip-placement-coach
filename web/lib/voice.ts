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
}

let token = 0;
const FEMALE = /female|zira|susan|hazel|samantha|karen|victoria|moira|tessa|fiona|aria|jenny|libby|sonia|natasha|heera|neerja|yasmin|clara|emma|ava|serena/i;
const MALE = /\bmale|david|mark|george|daniel|alex|guy|ryan|ravi|james|thomas|fred|oliver|william|prabhat|wayne|brian|christopher|eric|roger/i;
/** Speak text; resolves when finished or stopped. `voice` is a Gemini voice name for /api/tts;
 *  pitch/rate/voiceIndex vary the device-voice fallback so different speakers sound different. */
export async function speak(text: string, onStart?: () => void, o: { voice?: string; pitch?: number; rate?: number; voiceIndex?: number; gender?: "m" | "f" } = {}): Promise<void> {
  stopSpeaking();
  const mine = ++token;
  const clean = text.replace(/[*_#`>]/g, "").slice(0, 600);
  if (!clean.trim()) return;
  let blob: Blob | null = null;
  try { blob = await api.tts(clean, o.voice ?? ""); } catch { blob = null; }
  if (mine !== token) return;
  if (blob) {
    const a = new Audio(URL.createObjectURL(blob));
    current = a;
    onStart?.();
    await new Promise<void>((ok) => { settle = ok; a.onended = () => ok(); a.onerror = () => ok(); a.onpause = () => ok(); a.play().catch(() => ok()); });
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
    u.onstart = () => onStart?.(); u.onend = () => ok(); u.onerror = () => ok();
    speechSynthesis.speak(u);
  });
}
