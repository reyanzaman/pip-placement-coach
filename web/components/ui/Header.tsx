"use client";
import { PipAvatar } from "../graphics/PipAvatar";
import { usePip } from "@/lib/store";

export function Header() {
  const { state, mood } = usePip();
  const label = { idle: "Ready", thinking: "Working…", listening: "Listening…", speaking: "Speaking" }[mood];
  return (
    <header className="header">
      <div className="brand">
        <PipAvatar mood={mood} size={40} />
        <div style={{ minWidth: 0 }}>
          <b>Pip</b>
          <small aria-live="polite">{label} · your AI career agent</small>
        </div>
      </div>
      <div className="meta">
        {state?.model && <span className="chip-meta hide-sm" title="AI model in use"><span className="dot" aria-hidden />{state.model}</span>}
        <span className="chip-meta num" title="AI cost of this session">${(state?.spend_usd ?? 0).toFixed(3)}<span className="hide-sm">&nbsp;this session</span></span>
      </div>
    </header>
  );
}
