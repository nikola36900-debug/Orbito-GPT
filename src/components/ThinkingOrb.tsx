"use client";

import React, { useEffect, useState } from "react";
import { OrbitoLogo } from "./OrbitoLogo";

const PHASES = [
  "Thinking…",
  "Reasoning on Groq…",
  "Drafting reply…",
  "Finishing up…",
];

/**
 * Premium ChatGPT-meets-Neo-Tactile thinking indicator for Orbito GPT.
 */
export function ThinkingOrb() {
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => {
      const sec = (Date.now() - start) / 1000;
      setElapsed(sec);
      setPhaseIdx(Math.min(PHASES.length - 1, Math.floor(sec / 1.8)));
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="animate-message-in flex items-start gap-3.5">
      <div className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.04] ring-1 ring-white/15 shadow-[0_0_24px_rgba(56,189,248,0.22)]">
        <span
          aria-hidden="true"
          className="animate-orbito-spin pointer-events-none absolute -inset-[2px] rounded-full"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg, transparent 210deg, rgba(56,189,248,0.95) 315deg, rgba(255,255,255,0.95) 355deg, transparent 360deg)",
            WebkitMask:
              "radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 2px))",
            mask: "radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 2px))",
          }}
        />
        <OrbitoLogo size={22} animated />
      </div>

      <div className="flex flex-1 flex-col gap-3 pt-1">
        <div className="flex items-center gap-2.5">
          <div className="glass-pill inline-flex items-center gap-2.5 rounded-full px-3.5 py-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-300 shadow-[0_0_10px_rgba(125,211,252,0.95)] animate-pulse" />
            <span className="thinking-shimmer-text text-[13.5px] font-semibold tracking-tight">
              {PHASES[phaseIdx]}
            </span>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium tabular-nums text-zinc-400">
            {elapsed.toFixed(1)}s
          </span>
        </div>

        <div className="flex max-w-md flex-col gap-2 pl-0.5">
          <div className="thinking-skeleton-bar h-2.5 w-[88%] rounded-full" />
          <div
            className="thinking-skeleton-bar h-2.5 w-[64%] rounded-full"
            style={{ animationDelay: "180ms" }}
          />
          <div
            className="thinking-skeleton-bar h-2.5 w-[42%] rounded-full"
            style={{ animationDelay: "340ms" }}
          />
        </div>
      </div>
    </div>
  );
}
