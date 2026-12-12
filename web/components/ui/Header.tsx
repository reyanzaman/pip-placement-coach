"use client";
import { useState } from "react";
import { PipAvatar } from "../graphics/PipAvatar";
import { api } from "@/lib/api";
import { usePip } from "@/lib/store";
import { ThemeToggle } from "./Controls";
import { Icon } from "./Icon";

export function Header() {
  const { state, mood, act } = usePip();
  const [resetting, setResetting] = useState(false);
  const label = { idle: "Ready", thinking: "Working…", listening: "Listening…", speaking: "Speaking" }[mood];
  const spend = state?.spend_usd ?? 0;
  const reset = async () => {
    setResetting(true);
    await act(() => api.resetCost(), { quiet: true });
    setResetting(false);
  };
  return (
    <header className="header">
      <div className="brand">
        <PipAvatar mood={mood} size={40} badge />
        <div style={{ minWidth: 0 }}>
          <b>Pip</b>
          <small aria-live="polite">{label} · your AI career agent</small>
        </div>
      </div>
      <div className="meta">
        {state?.model && <span className="chip-meta hide-sm" title="AI model in use"><span className="dot" aria-hidden />{state.model}</span>}
        <span className="chip-meta num cost" title="AI cost of this session (since the last reset)">
          ${spend.toFixed(3)}<span className="hide-sm">&nbsp;this session</span>
          <button type="button" className="cost-reset" onClick={reset} disabled={resetting || !state || spend === 0}
            aria-label="Reset cost: start this session's AI cost and its limit from zero" title="Reset cost (the overall demo cap still applies)">
            {resetting ? <span className="spin" aria-hidden /> : <Icon name="reset" size={14} />}<span className="hide-sm">Reset cost</span>
          </button>
        </span>
        <ThemeToggle />
      </div>
    </header>
  );
}
