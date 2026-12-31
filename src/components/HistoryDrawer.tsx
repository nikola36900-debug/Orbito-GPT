"use client";

import React, { useMemo, useState } from "react";
import type { Conversation, ThemeAccent } from "@/lib/chatHistory";

type HistoryDrawerProps = {
  open: boolean;
  conversations: Conversation[];
  activeId: string | null;
  theme: ThemeAccent;
  onThemeChange: (t: ThemeAccent) => void;
  onExportActive: (fmt: "md" | "txt" | "pdf") => void;
  hasActiveMessages: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onNewChat: () => void;
  onClose: () => void;
};

const THEME_SWATCHES: { id: ThemeAccent; label: string; color: string }[] = [
  { id: "amber", label: "Amber", color: "#fb923c" },
  { id: "cyan", label: "Cyan", color: "#38bdf8" },
  { id: "violet", label: "Violet", color: "#c084fc" },
  { id: "emerald", label: "Emerald", color: "#34d399" },
];

function formatRelative(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString();
}

function getBucket(ts: number): "Today" | "Yesterday" | "Earlier" {
  const now = new Date();
  const startToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startYesterday = startToday - 24 * 60 * 60 * 1000;
  if (ts >= startToday) return "Today";
  if (ts >= startYesterday) return "Yesterday";
  return "Earlier";
}

export function HistoryDrawer({
  open,
  conversations,
  activeId,
  theme,
  onThemeChange,
  onExportActive,
  hasActiveMessages,
  onSelect,
  onDelete,
  onClearAll,
  onNewChat,
  onClose,
}: HistoryDrawerProps) {
  const [query, setQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? conversations.filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            c.messages.some((m) => m.text.toLowerCase().includes(q))
        )
      : conversations;

    const buckets: Record<"Today" | "Yesterday" | "Earlier", Conversation[]> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    };
    for (const c of filtered) {
      buckets[getBucket(c.updatedAt)].push(c);
    }
    return buckets;
  }, [conversations, query]);

  if (!open) return null;

  const totalMatches =
    grouped.Today.length + grouped.Yesterday.length + grouped.Earlier.length;

  return (
    <div
      className="no-print fixed inset-0 z-40 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Chat history"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close history backdrop"
        className="absolute inset-0 bg-black/55 backdrop-blur-sm"
      />

      <aside className="glass-panel animate-message-in relative z-10 flex h-full w-full max-w-[340px] flex-col rounded-none rounded-r-[28px] border-y-0 border-l-0 p-4 shadow-[24px_0_70px_rgba(0,0,0,0.72)]">
        {/* Drawer header */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] font-bold tracking-tight text-white">
              Chat History
            </h2>
            <span className="rounded-full border border-white/12 bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-300">
              {conversations.length}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat history"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition hover:bg-white/[0.14] hover:text-white"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* New chat pill */}
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onClose();
          }}
          className="white-glow-pill mb-3 flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-[13.5px] font-semibold"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
            <path d="M12 5v14M5 12h14" strokeLinecap="round" />
          </svg>
          <span>New chat</span>
        </button>

        {/* Export active chat pills */}
        {hasActiveMessages && (
          <div className="mb-3 flex items-center justify-between gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-2 py-1.5">
            <span className="pl-1.5 text-[11px] font-medium text-zinc-400">
              Export:
            </span>
            <div className="flex items-center gap-1">
              {(["md", "txt", "pdf"] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => {
                    onExportActive(fmt);
                    if (fmt === "pdf") onClose();
                  }}
                  className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 text-[10.5px] font-semibold uppercase text-zinc-200 transition hover:bg-white/[0.15] hover:text-white"
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Search input pill */}
        <div className="glass-input-well mb-3 flex items-center gap-2 rounded-full px-3.5 py-2">
          <svg className="h-3.5 w-3.5 shrink-0 text-zinc-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved chats..."
            aria-label="Search saved chats"
            className="w-full bg-transparent text-[13px] text-white placeholder-zinc-400/80 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-xs text-zinc-400 hover:text-white"
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        {/* Saved conversation list */}
        <div className="orbito-scroll flex-1 space-y-4 overflow-y-auto pr-1">
          {totalMatches === 0 ? (
            <div className="mt-10 px-4 text-center">
              <p className="text-[13.5px] font-medium text-zinc-300/80">
                {conversations.length === 0
                  ? "No saved chats yet"
                  : "No matching chats"}
              </p>
              <p className="mt-1 text-[12px] text-zinc-500">
                {conversations.length === 0
                  ? "Chats save locally and stay synced across new tabs."
                  : "Try a different search keyword."}
              </p>
            </div>
          ) : (
            (["Today", "Yesterday", "Earlier"] as const).map((bucket) => {
              const items = grouped[bucket];
              if (items.length === 0) return null;
              return (
                <div key={bucket}>
                  <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                    {bucket}
                  </p>
                  <div className="space-y-1.5">
                    {items.map((convo) => {
                      const isActive = convo.id === activeId;
                      return (
                        <div
                          key={convo.id}
                          className={`group flex items-center gap-2 rounded-2xl border px-3 py-2.5 transition ${
                            isActive
                              ? "border-sky-300/40 bg-white/[0.11] shadow-[0_0_20px_rgba(56,189,248,0.12)]"
                              : "border-white/8 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.08]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelect(convo.id);
                              onClose();
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-2">
                              {isActive && (
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.95)]" />
                              )}
                              <span className="truncate text-[13.5px] font-medium text-white">
                                {convo.title}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-zinc-400">
                              {convo.messages.length}{" "}
                              {convo.messages.length === 1 ? "msg" : "msgs"} ·{" "}
                              {formatRelative(convo.updatedAt)}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDelete(convo.id);
                            }}
                            aria-label={`Delete chat ${convo.title}`}
                            title="Delete chat"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-400 opacity-70 transition hover:bg-rose-500/20 hover:text-rose-200 hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                          >
                            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                              <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Theme accent swatches */}
        <div className="mt-3 border-t border-white/10 pt-3">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-500">
              Accent Theme
            </span>
            <div className="flex items-center gap-1.5">
              {THEME_SWATCHES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  title={s.label}
                  aria-label={`Switch theme to ${s.label}`}
                  onClick={() => onThemeChange(s.id)}
                  className={`h-5 w-5 rounded-full border transition ${
                    theme === s.id
                      ? "scale-110 border-white shadow-[0_0_12px_rgba(255,255,255,0.5)]"
                      : "border-white/20 opacity-70 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: s.color }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-500">
              Synced locally across tabs
            </span>

            {conversations.length > 0 &&
              (confirmClear ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="rounded-full border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 transition hover:bg-rose-500/30"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-300"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition hover:border-rose-400/30 hover:bg-rose-500/12 hover:text-rose-200"
                >
                  Clear all
                </button>
              ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
