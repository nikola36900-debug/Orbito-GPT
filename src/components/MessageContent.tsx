"use client";

import React, { useState } from "react";

type MessageContentProps = {
  text: string;
  streaming?: boolean;
};

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="my-3 overflow-hidden rounded-2xl border border-white/12 bg-black/55 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-3.5 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
          {lang || "code"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.14]"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="orbito-scroll overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-zinc-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Renders inline formatting: **bold**, *italic*, and `inline code`.
 */
function renderInline(line: string, keyPrefix: string): React.ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}-${i}`;
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={key} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={key}
          className="rounded-md border border-white/12 bg-white/[0.08] px-1.5 py-0.5 font-mono text-[0.88em] text-sky-200"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return (
        <em key={key} className="italic text-zinc-200">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={key}>{tok}</React.Fragment>;
  });
}

/**
 * Lightweight, safe React markdown renderer with code block copy pills
 * and a ChatGPT-style pulsing orb cursor while streaming.
 */
export function MessageContent({ text, streaming = false }: MessageContentProps) {
  const parts = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-[15px] leading-[1.68] text-zinc-100/95">
      {parts.map((part, pIdx) => {
        if (part.startsWith("```") && part.endsWith("```")) {
          const inner = part.slice(3, -3);
          const firstNewline = inner.indexOf("\n");
          const lang = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : "";
          const code = firstNewline >= 0 ? inner.slice(firstNewline + 1).replace(/\n$/, "") : inner;
          return <CodeBlock key={`code-${pIdx}`} lang={lang} code={code} />;
        }

        const blocks = part.split(/\n{2,}/);
        const isLastPart = pIdx === parts.length - 1;

        return blocks.map((block, bIdx) => {
          const trimmed = block.trim();
          if (!trimmed) return null;
          const isVeryLast = isLastPart && bIdx === blocks.length - 1;
          const lines = trimmed.split("\n");

          // Heading
          if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0])) {
            const level = lines[0].match(/^#+/)?.[0].length ?? 2;
            const headingText = lines[0].replace(/^#{1,3}\s+/, "");
            const sizeClass =
              level === 1
                ? "text-xl font-bold text-white mt-2"
                : level === 2
                  ? "text-lg font-semibold text-white mt-2"
                  : "text-[15.5px] font-semibold text-white mt-1.5";
            return (
              <h3 key={`h-${pIdx}-${bIdx}`} className={sizeClass}>
                {renderInline(headingText, `hi-${pIdx}-${bIdx}`)}
                {streaming && isVeryLast && <span className="orbito-stream-orb" />}
              </h3>
            );
          }

          // Bullet list
          if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
            return (
              <ul
                key={`ul-${pIdx}-${bIdx}`}
                className="my-1.5 space-y-1.5 pl-4"
              >
                {lines.map((l, li) => (
                  <li
                    key={li}
                    className="relative pl-2 text-zinc-100/95 before:absolute before:-left-2.5 before:top-[0.68em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-sky-300/80"
                  >
                    {renderInline(l.replace(/^\s*[-*•]\s+/, ""), `li-${pIdx}-${bIdx}-${li}`)}
                    {streaming && isVeryLast && li === lines.length - 1 && (
                      <span className="orbito-stream-orb" />
                    )}
                  </li>
                ))}
              </ul>
            );
          }

          // Ordered list
          if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
            return (
              <ol
                key={`ol-${pIdx}-${bIdx}`}
                className="my-1.5 list-decimal space-y-1.5 pl-5 marker:text-zinc-400"
              >
                {lines.map((l, li) => (
                  <li key={li} className="pl-1">
                    {renderInline(l.replace(/^\s*\d+[.)]\s+/, ""), `oi-${pIdx}-${bIdx}-${li}`)}
                    {streaming && isVeryLast && li === lines.length - 1 && (
                      <span className="orbito-stream-orb" />
                    )}
                  </li>
                ))}
              </ol>
            );
          }

          // Regular paragraph
          return (
            <p key={`p-${pIdx}-${bIdx}`} className="whitespace-pre-wrap">
              {lines.map((l, li) => (
                <React.Fragment key={li}>
                  {li > 0 && <br />}
                  {renderInline(l, `pl-${pIdx}-${bIdx}-${li}`)}
                </React.Fragment>
              ))}
              {streaming && isVeryLast && <span className="orbito-stream-orb" />}
            </p>
          );
        });
      })}

      {streaming && text.length === 0 && <span className="orbito-stream-orb" />}
    </div>
  );
}
