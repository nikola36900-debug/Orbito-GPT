"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";

type MessageContentProps = {
  text: string;
  streaming?: boolean;
};

const KEYWORDS = new Set([
  "import", "export", "from", "default", "const", "let", "var", "function",
  "return", "if", "else", "for", "while", "switch", "case", "break", "continue",
  "try", "catch", "finally", "throw", "new", "class", "extends", "implements",
  "interface", "type", "async", "await", "true", "false", "null", "undefined",
  "def", "elif", "lambda", "with", "as", "pass", "yield", "and", "or", "not",
  "in", "is", "None", "True", "False", "SELECT", "FROM", "WHERE", "INSERT",
  "UPDATE", "DELETE", "CREATE", "TABLE", "JOIN", "public", "private", "static",
  "void", "int", "float", "string", "boolean", "struct", "fn", "mut", "pub",
]);

/**
 * Zero-dependency lightweight syntax highlighter for code blocks.
 */
function highlightLine(line: string, lineKey: string): React.ReactNode {
  const tokens: React.ReactNode[] = [];
  const re =
    /(\/\/.*$|#(?![0-9a-fA-F]{3,8}\b).*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|<\/?[a-zA-Z][\w-]*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;

  while ((match = re.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(line.slice(lastIndex, match.index));
    }
    const tok = match[0];
    const k = `${lineKey}-${i++}`;

    if (tok.startsWith("//") || tok.startsWith("/*") || (tok.startsWith("#") && !/^#[0-9a-fA-F]+$/.test(tok))) {
      tokens.push(<span key={k} className="italic text-zinc-500">{tok}</span>);
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith("`")) {
      tokens.push(<span key={k} className="text-emerald-300/95">{tok}</span>);
    } else if (tok.startsWith("<")) {
      tokens.push(<span key={k} className="text-sky-300">{tok}</span>);
    } else if (/^\d/.test(tok)) {
      tokens.push(<span key={k} className="text-amber-300">{tok}</span>);
    } else if (KEYWORDS.has(tok)) {
      tokens.push(<span key={k} className="font-medium text-violet-300">{tok}</span>);
    } else {
      tokens.push(tok);
    }
    lastIndex = match.index + tok.length;
  }

  if (lastIndex < line.length) {
    tokens.push(line.slice(lastIndex));
  }
  return tokens;
}

function HtmlPreviewModal({
  html,
  title,
  onClose,
}: {
  html: string;
  title: string;
  onClose: () => void;
}) {
  const srcDoc = /<html[\s>]/i.test(html)
    ? html
    : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:16px;font-family:system-ui,-apple-system,sans-serif;background:#0b0d12;color:#f4f4f6}</style></head><body>${html}</body></html>`;

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label="Live code preview"
    >
      <div className="glass-panel flex h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px]">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.9)]" />
            <span className="text-[14px] font-semibold text-white">
              Live Preview · {title.toUpperCase()}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-zinc-300 transition hover:bg-white/[0.14] hover:text-white"
          >
            ×
          </button>
        </div>
        <iframe
          title="Generated HTML preview"
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          className="h-full w-full flex-1 bg-white"
        />
      </div>
    </div>,
    document.body
  );
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const lower = lang.toLowerCase();
  const canPreview =
    lower === "html" ||
    lower === "htm" ||
    lower === "svg" ||
    (!lower && /<(html|div|section|button|svg|canvas|style)\b/i.test(code));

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
    <>
      <div className="my-3 overflow-hidden rounded-2xl border border-white/12 bg-[#07090f]/85 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
        <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-3.5 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
            {lang || "code"}
          </span>
          <div className="flex items-center gap-1.5">
            {canPreview && (
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="rounded-full border border-sky-300/35 bg-sky-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-100 transition hover:bg-sky-400/25"
              >
                Preview
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.14]"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
        <pre className="orbito-scroll overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-zinc-200">
          <code>
            {code.split("\n").map((line, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && "\n"}
                {highlightLine(line, `ln-${idx}`)}
              </React.Fragment>
            ))}
          </code>
        </pre>
      </div>

      {previewOpen && (
        <HtmlPreviewModal
          html={code}
          title={lang || "html"}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </>
  );
}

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

export function MessageContent({ text, streaming = false }: MessageContentProps) {
  const parts = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-[15px] leading-[1.68] text-zinc-100/95">
      {parts.map((part, pIdx) => {
        if (part.startsWith("```") && part.endsWith("```")) {
          const inner = part.slice(3, -3);
          const firstNewline = inner.indexOf("\n");
          const lang = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : "";
          const code =
            firstNewline >= 0
              ? inner.slice(firstNewline + 1).replace(/\n$/, "")
              : inner;
          return <CodeBlock key={`code-${pIdx}`} lang={lang} code={code} />;
        }

        const blocks = part.split(/\n{2,}/);
        const isLastPart = pIdx === parts.length - 1;

        return blocks.map((block, bIdx) => {
          const trimmed = block.trim();
          if (!trimmed) return null;
          const isVeryLast = isLastPart && bIdx === blocks.length - 1;
          const lines = trimmed.split("\n");

          if (/^#{1,3}\s+/.test(lines[0])) {
            const level = lines[0].match(/^#+/)?.[0].length ?? 2;
            const headingText = lines[0].replace(/^#{1,3}\s+/, "");
            const sizeClass =
              level === 1
                ? "text-xl font-bold text-white mt-2"
                : level === 2
                  ? "text-lg font-semibold text-white mt-2"
                  : "text-[15.5px] font-semibold text-white mt-1.5";
            const restLines = lines.slice(1);
            return (
              <React.Fragment key={`h-${pIdx}-${bIdx}`}>
                <h3 className={sizeClass}>
                  {renderInline(headingText, `hi-${pIdx}-${bIdx}`)}
                  {streaming && isVeryLast && restLines.length === 0 && (
                    <span className="orbito-stream-orb" />
                  )}
                </h3>
                {restLines.length > 0 && (
                  <p className="whitespace-pre-wrap">
                    {restLines.map((l, li) => (
                      <React.Fragment key={li}>
                        {li > 0 && <br />}
                        {renderInline(l.replace(/^\s*[-*•]\s+/, "• "), `hr-${pIdx}-${bIdx}-${li}`)}
                      </React.Fragment>
                    ))}
                    {streaming && isVeryLast && <span className="orbito-stream-orb" />}
                  </p>
                )}
              </React.Fragment>
            );
          }

          if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
            return (
              <ul key={`ul-${pIdx}-${bIdx}`} className="my-1.5 space-y-1.5 pl-4">
                {lines.map((l, li) => (
                  <li
                    key={li}
                    className="relative pl-2 text-zinc-100/95 before:absolute before:-left-2.5 before:top-[0.68em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-sky-300/80"
                  >
                    {renderInline(
                      l.replace(/^\s*[-*•]\s+/, ""),
                      `li-${pIdx}-${bIdx}-${li}`
                    )}
                    {streaming && isVeryLast && li === lines.length - 1 && (
                      <span className="orbito-stream-orb" />
                    )}
                  </li>
                ))}
              </ul>
            );
          }

          if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
            return (
              <ol
                key={`ol-${pIdx}-${bIdx}`}
                className="my-1.5 list-decimal space-y-1.5 pl-5 marker:text-zinc-400"
              >
                {lines.map((l, li) => (
                  <li key={li} className="pl-1">
                    {renderInline(
                      l.replace(/^\s*\d+[.)]\s+/, ""),
                      `oi-${pIdx}-${bIdx}-${li}`
                    )}
                    {streaming && isVeryLast && li === lines.length - 1 && (
                      <span className="orbito-stream-orb" />
                    )}
                  </li>
                ))}
              </ol>
            );
          }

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
