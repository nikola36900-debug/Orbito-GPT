"use client";

import React from "react";

/**
 * Theme-aware obsidian studio backdrop with blurred curved orbital light arcs.
 * Colors automatically respond to `[data-theme="amber"|"cyan"|"violet"|"emerald"]`.
 */
export function AmbientBackdrop() {
  return (
    <div
      className="no-print pointer-events-none fixed inset-0 overflow-hidden bg-[#040406]"
      aria-hidden="true"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 52% 28%, rgba(59, 78, 114, 0.24) 0%, rgba(16, 20, 30, 0.12) 42%, rgba(4, 4, 6, 0) 72%)",
        }}
      />

      <div className="animate-orbit-drift absolute left-1/2 top-[34%] h-[620px] w-[1080px] -translate-x-1/2 -translate-y-1/2">
        <svg viewBox="0 0 1200 700" className="h-full w-full opacity-100" fill="none">
          <defs>
            <linearGradient id="accentArc" x1="15%" y1="65%" x2="80%" y2="20%">
              <stop offset="0%" stopColor="var(--accent-primary-deep)" stopOpacity="0" />
              <stop offset="30%" stopColor="var(--accent-primary-deep)" stopOpacity="0.62" />
              <stop offset="52%" stopColor="var(--accent-primary)" stopOpacity="0.92" />
              <stop offset="70%" stopColor="var(--accent-primary-soft)" stopOpacity="0.55" />
              <stop offset="100%" stopColor="var(--accent-primary-deep)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="steelArc" x1="10%" y1="15%" x2="90%" y2="85%">
              <stop offset="0%" stopColor="#1e293b" stopOpacity="0" />
              <stop offset="35%" stopColor="#94a3b8" stopOpacity="0.46" />
              <stop offset="55%" stopColor="#e2e8f0" stopOpacity="0.52" />
              <stop offset="80%" stopColor="var(--accent-secondary)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </linearGradient>
            <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="24" />
            </filter>
            <filter id="tightGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="7" />
            </filter>
          </defs>

          <ellipse
            cx="590"
            cy="350"
            rx="430"
            ry="185"
            transform="rotate(-14 590 350)"
            stroke="url(#steelArc)"
            strokeWidth="58"
            filter="url(#softGlow)"
          />
          <path
            d="M210 470 C360 220, 620 185, 845 315 C925 362, 955 435, 910 495"
            stroke="url(#accentArc)"
            strokeWidth="34"
            strokeLinecap="round"
            filter="url(#softGlow)"
          />
          <path
            d="M240 455 C390 232, 625 202, 830 322"
            stroke="url(#accentArc)"
            strokeWidth="10"
            strokeLinecap="round"
            filter="url(#tightGlow)"
          />
          <path
            d="M520 120 C680 140, 790 270, 720 405 C670 500, 560 540, 470 505"
            stroke="url(#accentArc)"
            strokeWidth="14"
            strokeLinecap="round"
            opacity="0.72"
            filter="url(#tightGlow)"
          />
          <ellipse
            cx="570"
            cy="325"
            rx="380"
            ry="152"
            transform="rotate(-11 570 325)"
            stroke="url(#steelArc)"
            strokeWidth="10"
            opacity="0.72"
            filter="url(#tightGlow)"
          />
        </svg>
      </div>

      <div
        className="animate-orbit-warm absolute left-[56%] top-[30%] h-[320px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background:
            "radial-gradient(ellipse at center, var(--accent-glow-warm) 0%, transparent 72%)",
          filter: "blur(38px)",
        }}
      />
      <div
        className="animate-orbit-cool absolute left-[34%] top-[48%] h-[360px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background:
            "radial-gradient(ellipse at center, var(--accent-glow-cool) 0%, transparent 74%)",
          filter: "blur(46px)",
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0 h-[42%]"
        style={{
          background:
            "linear-gradient(180deg, transparent 0%, rgba(4, 4, 6, 0.72) 55%, rgba(4, 4, 6, 0.96) 100%)",
        }}
      />
      <div className="orbito-grain absolute inset-0" />
    </div>
  );
}
