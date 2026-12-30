"use client";

import React, { useId } from "react";

type OrbitoLogoProps = {
  size?: number;
  animated?: boolean;
  className?: string;
};

/**
 * Exact 6-wedge tapering radial fan brand mark for Orbito chat.
 * When `animated` is true, each wedge illuminates in a staggered liquid wave.
 */
const WEDGES = [
  "M51.5 11.2 C53.8 10.6 60.2 10.0 62.6 10.0 C64.2 10.0 65.1 11.1 65.4 12.6 L72.4 48.0 C72.6 48.9 71.7 49.4 71.1 48.7 L50.1 14.5 C49.3 13.1 49.9 11.6 51.5 11.2 Z",
  "M35.4 27.6 C36.9 25.7 40.9 21.5 42.9 20.1 C44.2 19.2 45.7 19.7 46.6 21.0 L67.6 51.8 C68.1 52.5 67.4 53.3 66.7 52.8 L36.1 31.3 C34.8 30.4 34.4 28.8 35.4 27.6 Z",
  "M29.4 52.5 C29.8 49.5 31.3 43.3 32.5 40.9 C33.4 39.2 35.1 38.9 36.7 39.6 L65.8 54.6 C66.6 55.0 66.3 56.1 65.4 56.1 L31.9 55.6 C30.2 55.6 29.2 54.2 29.4 52.5 Z",
  "M40.3 73.9 C40.4 71.4 41.2 66.8 41.9 64.8 C42.4 63.3 43.8 62.7 45.3 62.7 L64.5 62.3 C65.4 62.3 65.6 63.5 64.8 63.9 L43.4 75.5 C41.9 76.3 40.2 75.6 40.3 73.9 Z",
  "M51.7 82.9 C51.1 81.2 50.4 78.7 50.2 77.3 C50.1 76.2 50.9 75.4 51.9 75.0 L64.0 69.9 C64.7 69.6 65.2 70.4 64.7 71.0 L54.2 83.4 C53.4 84.3 52.1 84.0 51.7 82.9 Z",
  "M62.6 83.8 C62.3 82.9 62.0 81.6 61.9 80.9 C61.9 80.2 62.3 79.6 62.9 79.2 L67.6 76.0 C68.1 75.6 68.7 76.1 68.5 76.7 L64.4 84.0 C64.0 84.7 62.9 84.6 62.6 83.8 Z",
];

export function OrbitoLogo({
  size = 26,
  animated = false,
  className = "",
}: OrbitoLogoProps) {
  const gradId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="24"
          y1="8"
          x2="74"
          y2="90"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="60%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
      </defs>
      <g fill={`url(#${gradId})`}>
        {WEDGES.map((d, index) => (
          <path
            key={index}
            d={d}
            className={animated ? "orbito-wedge-active" : undefined}
            style={
              animated
                ? { animationDelay: `${index * 0.14}s` }
                : undefined
            }
          />
        ))}
      </g>
    </svg>
  );
}
