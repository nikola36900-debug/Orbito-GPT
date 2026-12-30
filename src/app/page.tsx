"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { MessageContent } from "@/components/MessageContent";
import { OrbitoLogo } from "@/components/OrbitoLogo";
import { ThinkingOrb } from "@/components/ThinkingOrb";

type Message = {
  id: string;
  role: "user" | "ai";
  text: string;
  model?: string;
  isError?: boolean;
};

const MODELS = [
  { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", short: "120B" },
  { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B", short: "20B" },
  { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B", short: "Llama 70B" },
  { id: "llama-3.1-8b-instant", label: "Llama 3.1 8B", short: "Llama 8B" },
] as const;

const STARTER_PROMPTS = [
  {
    label: "Explain deeply",
    prompt: "Explain how transformers work in plain English with a quick analogy.",
    icon: "sparkles",
  },
  {
    label: "Write code",
    prompt: "Write a clean TypeScript fetch wrapper with retry and timeout support.",
    icon: "code",
  },
  {
    label: "Brainstorm",
    prompt: "Give me 5 creative side-project ideas using an AI chat API.",
    icon: "orbit",
  },
  {
    label: "Draft copy",
    prompt: "Write a punchy hero headline and subheadline for a fast AI assistant.",
    icon: "compass",
  },
] as const;

function StarterIcon({ name }: { name: (typeof STARTER_PROMPTS)[number]["icon"] }) {
  if (name === "sparkles") {
    return (
      <svg className="h-3.5 w-3.5 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "code") {
    return (
      <svg className="h-3.5 w-3.5 text-sky-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M8 9l-4 3 4 3M16 9l4 3-4 3M13.5 6l-3 12" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "orbit") {
    return (
      <svg className="h-3.5 w-3.5 text-orange-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="12" cy="12" r="3" />
        <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-24 12 12)" />
      </svg>
    );
  }
  return (
    <svg className="h-3.5 w-3.5 text-cyan-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="9" />
      <polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" strokeLinejoin="round" />
    </svg>
  );
}

export default function Home() {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(MODELS[0].id);
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const streamTimerRef = useRef<number | null>(null);
  const fullStreamTextRef = useRef<string>("");
  const abortRef = useRef<AbortController | null>(null);

  const isBusy = loading || streamingId !== null;
  const hasMessages = messages.length > 0 || loading;
  const activeModel = MODELS.find((m) => m.id === selectedModel) ?? MODELS[0];

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    bottomRef.current?.scrollIntoView({ behavior, block: "end" });
  }, []);

  useEffect(() => {
    if (messages.length > 0 || loading) {
      scrollToBottom(streamingId ? "auto" : "smooth");
    }
  }, [messages, loading, streamingText, streamingId, scrollToBottom]);

  useEffect(() => {
    return () => {
      if (streamTimerRef.current !== null) {
        window.clearInterval(streamTimerRef.current);
      }
      abortRef.current?.abort();
    };
  }, []);

  const stopStreamingImmediately = useCallback(() => {
    if (streamTimerRef.current !== null) {
      window.clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (streamingId) {
      setStreamingText(fullStreamTextRef.current);
      setStreamingId(null);
    }
    setLoading(false);
  }, [streamingId]);

  const revealReplySmoothly = useCallback((id: string, fullText: string) => {
    if (streamTimerRef.current !== null) {
      window.clearInterval(streamTimerRef.current);
    }
    fullStreamTextRef.current = fullText;
    setStreamingId(id);
    setStreamingText("");

    const chunks = fullText.match(/\S+\s*|\n+/g) ?? [fullText];
    const step = Math.max(1, Math.ceil(chunks.length / 80));
    const intervalMs = chunks.length > 160 ? 16 : 24;
    let index = 0;

    streamTimerRef.current = window.setInterval(() => {
      index += step;
      if (index >= chunks.length) {
        setStreamingText(fullText);
        setStreamingId(null);
        if (streamTimerRef.current !== null) {
          window.clearInterval(streamTimerRef.current);
          streamTimerRef.current = null;
        }
      } else {
        setStreamingText(chunks.slice(0, index).join(""));
      }
    }, intervalMs);
  }, []);

  const submitPrompt = useCallback(
    async (rawText: string, baseMessages?: Message[]) => {
      const userMessage = rawText.trim();
      if (!userMessage || isBusy) return;

      const priorMessages = baseMessages ?? messages;
      const userMsg: Message = {
        id: `u-${Date.now()}`,
        role: "user",
        text: userMessage,
      };

      setMessages([...priorMessages, userMsg]);
      setInput("");
      setLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const historyPayload = priorMessages
          .filter((m) => !m.isError)
          .map((m) => ({ role: m.role, text: m.text }));

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: userMessage,
            history: historyPayload,
            model: selectedModel,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          setLoading(false);
          abortRef.current = null;
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: "ai",
              text:
                errJson?.error ||
                "Something went wrong while generating a reply.",
              isError: true,
            },
          ]);
          return;
        }

        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("text/plain") && res.body) {
          const aiId = `a-${Date.now()}`;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let accumulated = "";
          let inserted = false;

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            const chunk = decoder.decode(value, { stream: true });
            if (!chunk) continue;
            accumulated += chunk;
            fullStreamTextRef.current = accumulated;

            if (!inserted) {
              inserted = true;
              setLoading(false);
              setStreamingId(aiId);
              setStreamingText(accumulated);
              setMessages((prev) => [
                ...prev,
                {
                  id: aiId,
                  role: "ai",
                  text: accumulated,
                  model: activeModel.label,
                },
              ]);
            } else {
              setStreamingText(accumulated);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === aiId ? { ...m, text: accumulated } : m
                )
              );
            }
          }

          abortRef.current = null;
          setLoading(false);
          setStreamingId(null);

          if (!inserted) {
            setMessages((prev) => [
              ...prev,
              {
                id: `e-${Date.now()}`,
                role: "ai",
                text: "Empty response received from model.",
                isError: true,
              },
            ]);
          }
          return;
        }

        const data = await res.json();
        setLoading(false);
        abortRef.current = null;

        if (data.reply) {
          const aiId = `a-${Date.now()}`;
          setMessages((prev) => [
            ...prev,
            { id: aiId, role: "ai", text: data.reply, model: activeModel.label },
          ]);
          revealReplySmoothly(aiId, data.reply);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: "ai",
              text: data.error || "Something went wrong while generating a reply.",
              isError: true,
            },
          ]);
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          return;
        }
        setLoading(false);
        abortRef.current = null;
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "ai",
            text: "Could not reach the Orbito GPT server. Please try again.",
            isError: true,
          },
        ]);
      } finally {
        inputRef.current?.focus();
      }
    },
    [isBusy, messages, selectedModel, activeModel.label, revealReplySmoothly]
  );

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isBusy) return;
    void submitPrompt(input);
  }

  function handleNewChat() {
    stopStreamingImmediately();
    setMessages([]);
    setInput("");
    setStreamingText("");
    inputRef.current?.focus();
  }

  async function handleCopyMessage(msg: Message) {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  }

  function handleRetryLast() {
    if (isBusy) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === "user");
    if (lastUserIdx === -1) return;
    const actualIdx = messages.length - 1 - lastUserIdx;
    const lastUser = messages[actualIdx];
    const prior = messages.slice(0, actualIdx);
    void submitPrompt(lastUser.text, prior);
  }

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(distance > 160);
  }

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#040406] font-sans text-zinc-100">
      <AmbientBackdrop />

      {/* Floating Glass Pill Header */}
      <header className="relative z-20 flex w-full justify-center px-4 pt-4 sm:px-6">
        <div className="glass-pill flex w-full max-w-3xl items-center justify-between gap-2 rounded-full px-3 py-2 sm:px-4">
          <button
            type="button"
            onClick={handleNewChat}
            className="group flex items-center gap-2.5 rounded-full pr-2 text-left transition focus:outline-none"
            aria-label="Orbito GPT home"
          >
            <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] ring-1 ring-white/15 transition group-hover:ring-white/30">
              <OrbitoLogo size={19} animated={loading} />
            </span>
            <span className="flex items-baseline gap-1.5 text-[16px] tracking-tight">
              <span className="font-bold text-white">Orbito</span>
              <span className="font-medium text-sky-300/90">GPT</span>
            </span>
          </button>

          <div className="flex items-center gap-2">
            {/* Active model pill */}
            <div className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[12px] font-medium text-zinc-300 md:inline-flex">
              <span className="text-zinc-500">Groq ·</span>
              <span className="text-white">{activeModel.short}</span>
            </div>

            {/* Live status pill */}
            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[12px] font-medium text-zinc-300">
              <span
                className={`h-1.5 w-1.5 rounded-full transition ${
                  isBusy
                    ? "bg-sky-300 shadow-[0_0_10px_rgba(125,211,252,0.95)] animate-pulse"
                    : "bg-emerald-300/90 shadow-[0_0_8px_rgba(110,231,183,0.7)]"
                }`}
              />
              <span className="hidden sm:inline">
                {loading
                  ? "Thinking"
                  : streamingId
                    ? "Responding"
                    : "Ready"}
              </span>
            </div>

            {hasMessages && (
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/14 bg-white/[0.06] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:border-white/25 hover:bg-white/[0.12] active:scale-95"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                </svg>
                <span>New chat</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Scrollable Chat Viewport */}
      <main
        ref={scrollRef}
        onScroll={handleScroll}
        className="orbito-scroll relative z-10 flex-1 overflow-y-auto px-4 pb-6 pt-6 sm:px-6"
      >
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col">
          {!hasMessages ? (
            <div className="flex flex-1 flex-col items-center justify-center py-6 sm:py-10">
              <div className="glass-pill mb-5 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[12.5px] font-medium text-zinc-200">
                <OrbitoLogo size={14} />
                <span>Orbito GPT</span>
                <span className="h-1 w-1 rounded-full bg-white/30" />
                <span className="text-sky-300/90">Groq OpenAI API</span>
              </div>

              <h1 className="orbito-hero-title mb-7 text-center text-[40px] font-bold leading-[1.06] sm:text-[56px]">
                Think faster.
              </h1>

              <div className="glass-panel w-full max-w-2xl rounded-[30px] p-6 sm:p-8">
                <div className="mb-5 text-center">
                  <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] shadow-[0_0_32px_rgba(56,189,248,0.16)]">
                    <OrbitoLogo size={28} />
                  </div>
                  <h2 className="text-[22px] font-semibold tracking-tight text-white sm:text-[25px]">
                    Welcome to Orbito GPT
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-md text-[14.5px] leading-relaxed text-zinc-300/75">
                    Choose a Groq-powered model pill below and start chatting at ultra-low latency.
                  </p>
                </div>

                {/* Model Selector Pill Set */}
                <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
                  {MODELS.map((m) => {
                    const active = m.id === selectedModel;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedModel(m.id)}
                        className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition active:scale-95 ${
                          active
                            ? "white-glow-pill"
                            : "border border-white/12 bg-white/[0.04] text-zinc-300 hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {/* Starter Prompt Pill Set */}
                <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-white/10 pt-5">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => void submitPrompt(item.prompt)}
                      className="glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[13.5px] font-medium text-zinc-100 hover:-translate-y-0.5 active:scale-[0.97]"
                    >
                      <StarterIcon name={item.icon} />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-6 pb-4">
              {messages.map((msg, idx) => {
                const isLastAi =
                  msg.role === "ai" && idx === messages.length - 1;
                const isStreamingThis = msg.id === streamingId;
                const displayText = isStreamingThis ? streamingText : msg.text;

                if (msg.role === "user") {
                  return (
                    <div
                      key={msg.id}
                      className="animate-message-in flex justify-end"
                    >
                      <div className="user-glass-bubble max-w-[82%] rounded-[24px] rounded-br-[8px] px-5 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-white">
                        {msg.text}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className="animate-message-in group flex items-start gap-3.5"
                  >
                    <div
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${
                        msg.isError
                          ? "border-rose-400/35 bg-rose-500/10"
                          : isStreamingThis
                            ? "border-sky-300/45 bg-white/[0.06] shadow-[0_0_22px_rgba(56,189,248,0.28)]"
                            : "border-white/14 bg-white/[0.05]"
                      }`}
                    >
                      <OrbitoLogo size={21} animated={isStreamingThis} />
                    </div>

                    <div className="min-w-0 flex-1 pt-0.5">
                      <div className="mb-1 flex items-center gap-2">
                        <span className="text-[12.5px] font-semibold tracking-tight text-zinc-300">
                          Orbito GPT
                        </span>
                        {msg.model && !msg.isError && (
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] font-medium text-zinc-400">
                            {msg.model}
                          </span>
                        )}
                      </div>

                      {msg.isError ? (
                        <div className="inline-flex items-center gap-2 rounded-2xl border border-rose-400/25 bg-rose-500/10 px-4 py-2.5 text-[14px] text-rose-200 backdrop-blur-xl">
                          <span>{msg.text}</span>
                        </div>
                      ) : (
                        <MessageContent
                          text={displayText}
                          streaming={isStreamingThis}
                        />
                      )}

                      {!isStreamingThis && (
                        <div
                          className={`mt-2.5 flex items-center gap-1.5 transition-opacity duration-200 ${
                            isLastAi
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                          }`}
                        >
                          {!msg.isError && (
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11.5px] font-medium text-zinc-400 transition hover:border-white/22 hover:bg-white/[0.09] hover:text-white"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <svg className="h-3 w-3 text-emerald-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                                    <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                  <span className="text-emerald-200">Copied</span>
                                </>
                              ) : (
                                <>
                                  <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                                    <rect x="9" y="9" width="11" height="11" rx="2" />
                                    <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                                  </svg>
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          )}

                          {isLastAi && !isBusy && (
                            <button
                              type="button"
                              onClick={handleRetryLast}
                              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11.5px] font-medium text-zinc-400 transition hover:border-white/22 hover:bg-white/[0.09] hover:text-white"
                            >
                              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                                <path d="M3 12a9 9 0 103-6.7L3 8" strokeLinecap="round" strokeLinejoin="round" />
                                <path d="M3 3v5h5" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                              <span>Retry</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {loading && <ThinkingOrb />}
            </div>
          )}
          <div ref={bottomRef} className="h-2 shrink-0" />
        </div>
      </main>

      {showScrollBtn && (
        <div className="pointer-events-none fixed inset-x-0 bottom-28 z-30 flex justify-center">
          <button
            type="button"
            onClick={() => scrollToBottom("smooth")}
            className="glass-pill pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-200 hover:-translate-y-0.5"
            aria-label="Scroll to bottom"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 5v14M6 13l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      )}

      {/* Floating Glassmorphism Pill Composer Dock */}
      <footer className="relative z-20 px-4 pb-4 pt-2 sm:px-6 sm:pb-5">
        <div className="relative mx-auto w-full max-w-3xl">
          {isBusy && (
            <div
              aria-hidden="true"
              className="animate-composer-halo pointer-events-none absolute -inset-1 rounded-[34px]"
              style={{
                background:
                  "linear-gradient(90deg, rgba(251,146,60,0.38), rgba(56,189,248,0.45), rgba(255,255,255,0.28))",
              }}
            />
          )}

          <form
            onSubmit={handleFormSubmit}
            className="glass-panel relative flex items-center gap-2.5 rounded-[30px] p-2 sm:p-2.5"
          >
            <div className="glass-input-well flex flex-1 items-center gap-2.5 rounded-full px-4 py-2.5 sm:px-5">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={`Message ${activeModel.label}...`}
                aria-label="Message Orbito GPT"
                className="w-full bg-transparent text-[15px] text-white placeholder-zinc-400/80 outline-none"
                autoComplete="off"
              />
            </div>

            {isBusy ? (
              <button
                type="button"
                onClick={stopStreamingImmediately}
                aria-label="Stop response"
                className="white-glow-pill inline-flex h-[46px] shrink-0 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold"
              >
                <span className="relative flex h-4 w-4 items-center justify-center">
                  <span className="animate-orbito-spin absolute inset-0 rounded-full border-2 border-zinc-900/20 border-t-zinc-950" />
                  <span className="h-1.5 w-1.5 rounded-[2px] bg-zinc-950" />
                </span>
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="white-glow-pill inline-flex h-[46px] shrink-0 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
              >
                <span>Send</span>
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M12 19V5M6 11l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
          </form>

          <p className="mt-2.5 text-center text-[11.5px] font-medium tracking-wide text-zinc-500">
            Powered by Groq OpenAI-compatible API · Add GROQ_API_KEY in .env.local
          </p>
        </div>
      </footer>
    </div>
  );
}
