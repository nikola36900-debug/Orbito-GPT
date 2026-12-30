"use client";

import React from "react";

/**
 * Obsidian studio backdrop with blurred warm amber-copper and cool slate-blue
 * curved orbital light arcs matching the premium glassmorphism reference.
 */
export function AmbientBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden bg-[#040406]"
      aria-hidden="true"
    >
      {/* Subtle deep slate radial atmosphere */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 52% 28%, rgba(59, 78, 114, 0.24) 0%, rgba(16, 20, 30, 0.12) 42%, rgba(4, 4, 6, 0) 72%)",
        }}
      />

      {/* Swirling orbital curved light sculpture */}
      <div className="animate-orbit-drift absolute left-1/2 top-[34%] h-[620px] w-[1080px] -translate-x-1/2 -translate-y-1/2">
        <svg
          viewBox="0 0 1200 700"
          className="h-full w-full opacity-100"
          fill="none"
        >
          <defs>
            <linearGradient id="amberArc" x1="15%" y1="65%" x2="80%" y2="20%">
              <stop offset="0%" stopColor="#92400e" stopOpacity="0" />
              <stop offset="30%" stopColor="#ea580c" stopOpacity="0.62" />
              <stop offset="52%" stopColor="#fb923c" stopOpacity="0.92" />
              <stop offset="70%" stopColor="#fdba74" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#7c2d12" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="steelArc" x1="10%" y1="15%" x2="90%" y2="85%">
              <stop offset="0%" stopColor="#1e293b" stopOpacity="0" />
              <stop offset="35%" stopColor="#94a3b8" stopOpacity="0.46" />
              <stop offset="55%" stopColor="#e2e8f0" stopOpacity="0.52" />
              <stop offset="80%" stopColor="#38bdf8" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </linearGradient>
            <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="24" />
            </filter>
            <filter id="tightGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="7" />
            </filter>
          </defs>

          {/* Deep metallic curved ring volume */}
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

          {/* Glowing copper-amber inner ring sweep */}
          <path
            d="M210 470 C360 220, 620 185, 845 315 C925 362, 955 435, 910 495"
            stroke="url(#amberArc)"
            strokeWidth="34"
            strokeLinecap="round"
            filter="url(#softGlow)"
          />
          <path
            d="M240 455 C390 232, 625 202, 830 322"
            stroke="url(#amberArc)"
            strokeWidth="10"
            strokeLinecap="round"
            filter="url(#tightGlow)"
          />

          {/* Secondary intersecting warm horizon arc */}
          <path
            d="M520 120 C680 140, 790 270, 720 405 C670 500, 560 540, 470 505"
            stroke="url(#amberArc)"
            strokeWidth="14"
            strokeLinecap="round"
            opacity="0.72"
            filter="url(#tightGlow)"
          />

          {/* Crisp silver-blue specular rim highlight */}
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

      {/* Warm amber core hotspot */}
      <div
        className="animate-orbit-warm absolute left-[56%] top-[30%] h-[320px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(251, 146, 60, 0.24) 0%, rgba(234, 88, 12, 0.08) 45%, transparent 72%)",
          filter: "blur(38px)",
        }}
      />

      {/* Cool neo-tactile ice-cyan counter glow */}
      <div
        className="animate-orbit-cool absolute left-[34%] top-[48%] h-[360px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(125, 211, 252, 0.14) 0%, rgba(56, 189, 248, 0.05) 45%, transparent 74%)",
          filter: "blur(46px)",
        }}
      />

      {/* Bottom ambient vignette so floating composer stays ultra readable */}
      <div
        className="absolute inset-x-0 bottom-0 h-[42%]"
        style={{
          background:
            "linear-gradient(180deg, transparent 0%, rgba(4, 4, 6, 0.72) 55%, rgba(4, 4, 6, 0.96) 100%)",
        }}
      />

      {/* Ultra-fine film grain */}
      <div className="orbito-grain absolute inset-0" />
    </div>
  );
}
