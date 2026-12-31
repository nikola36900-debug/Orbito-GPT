"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { CameraModal } from "@/components/CameraModal";
import { HistoryDrawer } from "@/components/HistoryDrawer";
import { MessageContent } from "@/components/MessageContent";
import { OrbitoLogo } from "@/components/OrbitoLogo";
import { ThinkingOrb } from "@/components/ThinkingOrb";
import { VoiceRecorderBar } from "@/components/VoiceRecorderPill";
import {
  HISTORY_STORAGE_KEY,
  loadConversations,
  makeConversationTitle,
  saveConversations,
  upsertConversation,
  type Conversation,
  type SavedMessage,
} from "@/lib/chatHistory";

type AttachedImage = {
  id: string;
  name: string;
  dataUrl: string;
};

type AttachedFile = {
  id: string;
  name: string;
  size: number;
  text: string;
};

type Message = {
  id: string;
  role: "user" | "ai";
  text: string;
  model?: string;
  images?: { name: string; dataUrl: string }[];
  imageNames?: string[];
  files?: { name: string; size: number }[];
  isError?: boolean;
};

function toSavedMessages(msgs: Message[]): SavedMessage[] {
  return msgs.map((m) => ({
    id: m.id,
    role: m.role,
    text: m.text,
    model: m.model,
    imageNames:
      m.imageNames ?? (m.images?.length ? m.images.map((i) => i.name) : undefined),
    files: m.files,
    isError: m.isError,
  }));
}

function fromSavedMessages(msgs: SavedMessage[]): Message[] {
  return msgs.map((m) => ({
    id: m.id,
    role: m.role,
    text: m.text,
    model: m.model,
    imageNames: m.imageNames,
    files: m.files,
    isError: m.isError,
  }));
}

type VoiceState = "idle" | "recording" | "transcribing" | "uploading";

const MODELS = [
  { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", short: "120B" },
  { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B", short: "20B" },
  { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 Vision", short: "Vision" },
] as const;

const VOICE_LANGS = [
  { code: "auto", label: "Auto" },
  { code: "en", label: "EN" },
  { code: "hi", label: "HI" },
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
    label: "Analyze photo",
    action: "camera" as const,
    prompt: "",
    icon: "camera",
  },
  {
    label: "Analyze file",
    action: "file" as const,
    prompt: "",
    icon: "file",
  },
] as const;

const MAX_IMAGES = 3;
const MAX_FILES = 4;
const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB for text/code files
const MAX_FILE_CHARS = 40_000;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Compresses & resizes uploaded images cleanly so Vercel's 4.5 MB payload limit
 * is never exceeded while preserving crisp text for OCR/vision analysis.
 */
async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const maxDim = 1440;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL("image/jpeg", 0.84);
        resolve(out);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function isAudioFile(file: File): boolean {
  return (
    file.type.startsWith("audio/") ||
    /\.(mp3|wav|m4a|ogg|webm|flac|mpeg|mpga)$/i.test(file.name)
  );
}

function isImageFile(file: File): boolean {
  return (
    file.type.startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)
  );
}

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
  if (name === "camera") {
    return (
      <svg className="h-3.5 w-3.5 text-orange-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="12" cy="13" r="3" />
        <path d="M20 7h-3l-2-2H9L7 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z" />
      </svg>
    );
  }
  return (
    <svg className="h-3.5 w-3.5 text-cyan-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" strokeLinejoin="round" />
      <path d="M14 2v6h6M8 13h8M8 17h5" strokeLinecap="round" />
    </svg>
  );
}

export default function Home() {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>(MODELS[0].id);
  const [voiceLang, setVoiceLang] = useState<string>("auto");
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [attachedImages, setAttachedImages] = useState<AttachedImage[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [draggingOver, setDraggingOver] = useState(false);
  const [voiceToast, setVoiceToast] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const fullStreamTextRef = useRef<string>("");
  const abortRef = useRef<AbortController | null>(null);
  const activeChatIdRef = useRef<string | null>(null);
  const conversationsRef = useRef<Conversation[]>([]);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  // Load saved chat history on mount & sync live across open tabs
  useEffect(() => {
    const initial = loadConversations();
    setConversations(initial);
    conversationsRef.current = initial;

    function handleStorage(e: StorageEvent) {
      if (e.key === HISTORY_STORAGE_KEY) {
        const latest = loadConversations();
        setConversations(latest);
        conversationsRef.current = latest;
        const currentId = activeChatIdRef.current;
        if (currentId) {
          const match = latest.find((c) => c.id === currentId);
          if (!match) {
            setActiveChatId(null);
            setMessages([]);
          }
        }
      }
    }

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const persistMessages = useCallback(
    (chatId: string, nextMessages: Message[], modelLabel?: string) => {
      if (nextMessages.length === 0) return;
      const savedMsgs = toSavedMessages(nextMessages);
      const existing = conversationsRef.current.find((c) => c.id === chatId);
      const now = Date.now();
      const convo: Conversation = {
        id: chatId,
        title: makeConversationTitle(savedMsgs),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        model: modelLabel ?? existing?.model,
        messages: savedMsgs,
      };
      const updated = upsertConversation(conversationsRef.current, convo);
      conversationsRef.current = updated;
      setConversations(updated);
      saveConversations(updated);
    },
    []
  );

  const isBusy = loading || streamingId !== null;
  const hasMessages = messages.length > 0 || loading;
  const hasAttachments =
    attachedImages.length > 0 || attachedFiles.length > 0;
  const activeModel = MODELS.find((m) => m.id === selectedModel) ?? MODELS[0];
  const effectiveModelLabel =
    attachedImages.length > 0 ? "Qwen 3.8 Vision" : activeModel.label;
  const isVoiceActive = voiceState !== "idle";

  const showToast = useCallback((kind: "ok" | "error", text: string) => {
    setVoiceToast({ kind, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(
      () => {
        setVoiceToast(null);
        toastTimerRef.current = null;
      },
      kind === "error" ? 5000 : 2800
    );
  }, []);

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
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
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

  const handleTranscribedText = useCallback(
    (text: string) => {
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      showToast("ok", "Voice converted to text");
      window.setTimeout(() => inputRef.current?.focus(), 60);
    },
    [showToast]
  );

  const handleVoiceError = useCallback(
    (msg: string) => {
      showToast("error", msg);
    },
    [showToast]
  );

  const handleVoiceStateChange = useCallback(
    (state: "idle" | "recording" | "transcribing") => {
      setVoiceState(state);
    },
    []
  );

  const processAudioFile = useCallback(
    async (file: File) => {
      setVoiceState("uploading");
      try {
        const form = new FormData();
        form.append("audio", file);
        if (voiceLang !== "auto") {
          form.append("language", voiceLang);
        }

        const res = await fetch("/api/transcribe", {
          method: "POST",
          body: form,
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.text) {
          showToast("error", data?.error || "Could not transcribe audio file.");
        } else {
          handleTranscribedText(data.text);
        }
      } catch {
        showToast("error", "Network error while transcribing audio file.");
      } finally {
        setVoiceState("idle");
      }
    },
    [handleTranscribedText, showToast, voiceLang]
  );

  const processFilesList = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0 || isBusy || isVoiceActive) return;

      for (const file of files) {
        if (isImageFile(file)) {
          if (attachedImages.length >= MAX_IMAGES) {
            showToast("error", `You can attach up to ${MAX_IMAGES} photos.`);
            continue;
          }
          try {
            const dataUrl = await compressImageToDataUrl(file);
            setAttachedImages((prev) =>
              prev.length >= MAX_IMAGES
                ? prev
                : [
                    ...prev,
                    {
                      id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      name: file.name || "photo.jpg",
                      dataUrl,
                    },
                  ]
            );
            showToast("ok", `Photo ready · auto-using Qwen 3.8 Vision`);
          } catch {
            showToast("error", `Could not read image "${file.name}".`);
          }
        } else if (isAudioFile(file)) {
          await processAudioFile(file);
        } else if (/\.pdf$/i.test(file.name)) {
          showToast(
            "error",
            "Tip: take a quick screenshot/photo of a PDF page for instant Vision analysis, or upload .txt/.md/.csv/.json/code files."
          );
        } else {
          if (attachedFiles.length >= MAX_FILES) {
            showToast("error", `You can attach up to ${MAX_FILES} files.`);
            continue;
          }
          if (file.size > MAX_TEXT_FILE_BYTES) {
            showToast("error", `"${file.name}" is too large (max 2 MB for text/code files).`);
            continue;
          }
          try {
            const raw = await file.text();
            if (raw.includes("\u0000")) {
              showToast(
                "error",
                `"${file.name}" looks binary. Attach photos, audio, or text/code/CSV/JSON files.`
              );
              continue;
            }
            const clipped = raw.slice(0, MAX_FILE_CHARS);
            setAttachedFiles((prev) =>
              prev.length >= MAX_FILES
                ? prev
                : [
                    ...prev,
                    {
                      id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      name: file.name,
                      size: file.size,
                      text: clipped,
                    },
                  ]
            );
            showToast("ok", `Attached ${file.name}`);
          } catch {
            showToast("error", `Could not read "${file.name}".`);
          }
        }
      }
      window.setTimeout(() => inputRef.current?.focus(), 60);
    },
    [attachedFiles.length, attachedImages.length, isBusy, isVoiceActive, processAudioFile, showToast]
  );

  function handleCameraCapture(dataUrl: string, name: string) {
    setAttachedImages((prev) =>
      prev.length >= MAX_IMAGES
        ? prev
        : [
            ...prev,
            {
              id: `cam-${Date.now()}`,
              name,
              dataUrl,
            },
          ]
    );
    showToast("ok", "Photo captured · ask anything or hit Send");
    window.setTimeout(() => inputRef.current?.focus(), 80);
  }

  const submitPrompt = useCallback(
    async (rawText: string, baseMessages?: Message[]) => {
      const userMessage = rawText.trim();
      const imagesToSend = baseMessages ? [] : attachedImages;
      const filesToSend = baseMessages ? [] : attachedFiles;

      if (
        (!userMessage && imagesToSend.length === 0 && filesToSend.length === 0) ||
        isBusy
      ) {
        return;
      }

      const priorMessages = baseMessages ?? messages;
      const chatId = activeChatIdRef.current ?? `chat-${Date.now()}`;
      if (activeChatIdRef.current !== chatId) {
        activeChatIdRef.current = chatId;
        setActiveChatId(chatId);
      }

      const modelForTurn =
        imagesToSend.length > 0 ? "qwen/qwen3.8-27b" : selectedModel;
      const labelForTurn =
        MODELS.find((m) => m.id === modelForTurn)?.label ?? activeModel.label;

      const userMsg: Message = {
        id: `u-${Date.now()}`,
        role: "user",
        text: userMessage,
        images:
          imagesToSend.length > 0
            ? imagesToSend.map((i) => ({ name: i.name, dataUrl: i.dataUrl }))
            : undefined,
        imageNames:
          imagesToSend.length > 0
            ? imagesToSend.map((i) => i.name)
            : undefined,
        files:
          filesToSend.length > 0
            ? filesToSend.map((f) => ({ name: f.name, size: f.size }))
            : undefined,
      };

      const nextWithUser = [...priorMessages, userMsg];
      setMessages(nextWithUser);
      persistMessages(chatId, nextWithUser, labelForTurn);
      setInput("");
      if (!baseMessages) {
        setAttachedImages([]);
        setAttachedFiles([]);
      }
      setLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const historyPayload = priorMessages
          .filter((m) => !m.isError)
          .map((m) => ({
            role: m.role,
            text:
              m.text ||
              (m.images?.length ? "[Shared photo]" : m.files?.length ? "[Shared file]" : ""),
          }));

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: userMessage,
            history: historyPayload,
            model: modelForTurn,
            images: imagesToSend.map((i) => i.dataUrl),
            files: filesToSend.map((f) => ({ name: f.name, text: f.text })),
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
                  model: labelForTurn,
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
          } else {
            persistMessages(
              chatId,
              [
                ...nextWithUser,
                {
                  id: aiId,
                  role: "ai",
                  text: accumulated,
                  model: labelForTurn,
                },
              ],
              labelForTurn
            );
          }
          return;
        }

        const data = await res.json();
        setLoading(false);
        abortRef.current = null;

        if (data.reply) {
          const aiId = `a-${Date.now()}`;
          const finalList: Message[] = [
            ...nextWithUser,
            { id: aiId, role: "ai", text: data.reply, model: labelForTurn },
          ];
          setMessages(finalList);
          persistMessages(chatId, finalList, labelForTurn);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: "ai",
              text: data.error || "Something went wrong.",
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
    [attachedFiles, attachedImages, isBusy, messages, persistMessages, selectedModel, activeModel.label]
  );

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isBusy || isVoiceActive) return;
    void submitPrompt(input);
  }

  function handleNewChat() {
    stopStreamingImmediately();
    activeChatIdRef.current = null;
    setActiveChatId(null);
    setMessages([]);
    setInput("");
    setAttachedImages([]);
    setAttachedFiles([]);
    setStreamingText("");
    setVoiceToast(null);
    inputRef.current?.focus();
  }

  function handleSelectConversation(id: string) {
    stopStreamingImmediately();
    const target = conversationsRef.current.find((c) => c.id === id);
    if (!target) return;
    activeChatIdRef.current = target.id;
    setActiveChatId(target.id);
    setMessages(fromSavedMessages(target.messages));
    setAttachedImages([]);
    setAttachedFiles([]);
    setVoiceToast(null);
    window.setTimeout(() => scrollToBottom("auto"), 40);
  }

  function handleDeleteConversation(id: string) {
    const updated = conversationsRef.current.filter((c) => c.id !== id);
    conversationsRef.current = updated;
    setConversations(updated);
    saveConversations(updated);
    if (activeChatIdRef.current === id) {
      activeChatIdRef.current = null;
      setActiveChatId(null);
      setMessages([]);
    }
  }

  function handleClearAllConversations() {
    conversationsRef.current = [];
    setConversations([]);
    saveConversations([]);
    activeChatIdRef.current = null;
    setActiveChatId(null);
    setMessages([]);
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

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    if (!draggingOver) setDraggingOver(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDraggingOver(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDraggingOver(false);
    if (e.dataTransfer?.files?.length) {
      void processFilesList(e.dataTransfer.files);
    }
  }

  return (
    <div
      className="relative flex h-dvh flex-col overflow-hidden bg-[#040406] font-sans text-zinc-100"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <AmbientBackdrop />

      {/* Drag & drop overlay */}
      {draggingOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-lg">
          <div className="glass-panel rounded-[30px] px-10 py-8 text-center">
            <p className="text-xl font-semibold text-white">
              Drop photos, audio, or files here
            </p>
            <p className="mt-1.5 text-sm text-zinc-300/80">
              Vision analysis · Whisper voice-to-text · Code &amp; doc Q&amp;A
            </p>
          </div>
        </div>
      )}

      {/* Live camera capture modal */}
      {cameraOpen && (
        <CameraModal
          onCapture={handleCameraCapture}
          onClose={() => setCameraOpen(false)}
        />
      )}

      {/* Cross-tab synced Chat History drawer */}
      <HistoryDrawer
        open={historyOpen}
        conversations={conversations}
        activeId={activeChatId}
        onSelect={handleSelectConversation}
        onDelete={handleDeleteConversation}
        onClearAll={handleClearAllConversations}
        onNewChat={handleNewChat}
        onClose={() => setHistoryOpen(false)}
      />

      {/* Unified hidden input: photos, audio, text/code/CSV/JSON files */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac,.txt,.md,.csv,.tsv,.json,.xml,.yaml,.yml,.log,.html,.css,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.go,.rs,.sql,.sh,.pdf"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void processFilesList(e.target.files);
          }
          e.target.value = "";
        }}
        aria-label="Attach photo, audio, or file"
      />

      {/* Floating Glass Pill Header */}
      <header className="relative z-20 flex w-full justify-center px-4 pt-4 sm:px-6">
        <div className="glass-pill flex w-full max-w-3xl items-center justify-between gap-2 rounded-full px-3 py-2 sm:px-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1.5 text-[12px] font-medium text-zinc-200 transition hover:border-white/25 hover:bg-white/[0.12] hover:text-white active:scale-95"
              aria-label="Open chat history"
              title="Chat history (saved locally)"
            >
              <svg className="h-3.5 w-3.5 text-sky-300/90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.95">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="hidden sm:inline">History</span>
              {conversations.length > 0 && (
                <span className="rounded-full bg-white/14 px-1.5 py-0.5 text-[10.5px] font-semibold leading-none tabular-nums text-white">
                  {conversations.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              className="group flex items-center gap-2 rounded-full pr-1 text-left transition focus:outline-none"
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
          </div>

          <div className="flex items-center gap-2">
            {/* Active model pill */}
            <div className="hidden items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1.5 text-[12px] font-medium text-zinc-200 md:inline-flex">
              <span className="text-zinc-300/75">Groq ·</span>
              <span className="text-white">
                {attachedImages.length > 0 ? "Vision" : activeModel.short}
              </span>
            </div>

            {/* Live status pill */}
            <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1.5 text-[12px] font-medium text-zinc-200">
              <span
                className={`h-1.5 w-1.5 rounded-full transition ${
                  voiceState === "recording"
                    ? "bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.95)] animate-pulse"
                    : isBusy || voiceState === "transcribing" || voiceState === "uploading"
                      ? "bg-sky-300 shadow-[0_0_10px_rgba(125,211,252,0.95)] animate-pulse"
                      : "bg-emerald-300/90 shadow-[0_0_8px_rgba(110,231,183,0.7)]"
                }`}
              />
              <span className="hidden sm:inline">
                {voiceState === "recording"
                  ? "Listening"
                  : voiceState === "transcribing" || voiceState === "uploading"
                    ? "Transcribing"
                    : loading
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
                <span>Voice</span>
                <span className="h-1 w-1 rounded-full bg-white/30" />
                <span>Vision</span>
                <span className="h-1 w-1 rounded-full bg-white/30" />
                <span className="text-sky-300/90">Files</span>
              </div>

              <h1 className="orbito-hero-title mb-7 text-center text-[38px] font-bold leading-[1.06] sm:text-[54px]">
                Speak, snap &amp; ask.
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
                    Talk with Whisper voice-to-text, snap or upload photos for AI vision analysis, or attach files &amp; code to get instant answers.
                  </p>
                </div>

                {/* Live Groq Model Selector Pill Set */}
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

                {/* Starter & Quick Action Pill Set */}
                <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-white/10 pt-5">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        if ("action" in item && item.action === "camera") {
                          setCameraOpen(true);
                        } else if ("action" in item && item.action === "file") {
                          fileInputRef.current?.click();
                        } else {
                          void submitPrompt(item.prompt);
                        }
                      }}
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
                      className="animate-message-in flex flex-col items-end gap-2"
                    >
                      {msg.images && msg.images.length > 0 ? (
                        <div className="flex flex-wrap justify-end gap-2">
                          {msg.images.map((img, i) => (
                            <img
                              key={i}
                              src={img.dataUrl}
                              alt={img.name}
                              className="max-h-48 max-w-[240px] rounded-2xl border border-white/18 object-cover shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
                            />
                          ))}
                        </div>
                      ) : msg.imageNames && msg.imageNames.length > 0 ? (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {msg.imageNames.map((name, i) => (
                            <div
                              key={i}
                              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[12px] font-medium text-zinc-200 backdrop-blur-xl"
                            >
                              <svg className="h-3.5 w-3.5 text-orange-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                                <rect x="3" y="3" width="18" height="18" rx="3" />
                                <circle cx="8.5" cy="8.5" r="1.5" />
                                <path d="M21 15l-5-5L5 21" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                              <span className="max-w-[180px] truncate">{name}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {msg.files && msg.files.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {msg.files.map((f, i) => (
                            <div
                              key={i}
                              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[12px] font-medium text-zinc-200 backdrop-blur-xl"
                            >
                              <svg className="h-3.5 w-3.5 text-sky-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" strokeLinejoin="round" />
                                <path d="M14 2v6h6" />
                              </svg>
                              <span className="max-w-[180px] truncate">{f.name}</span>
                              <span className="text-zinc-400">({formatBytes(f.size)})</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {msg.text && (
                        <div className="user-glass-bubble max-w-[82%] rounded-[24px] rounded-br-[8px] px-5 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-white">
                          {msg.text}
                        </div>
                      )}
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
        <div className="pointer-events-none fixed inset-x-0 bottom-36 z-30 flex justify-center">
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
          {/* Status / Error Pill Toast */}
          {voiceToast && (
            <div className="animate-message-in mb-2 flex justify-center">
              <div
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-[12px] font-medium backdrop-blur-xl ${
                  voiceToast.kind === "error"
                    ? "border-rose-400/30 bg-rose-500/15 text-rose-100"
                    : "border-emerald-300/30 bg-emerald-400/12 text-emerald-100"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    voiceToast.kind === "error" ? "bg-rose-300" : "bg-emerald-300"
                  }`}
                />
                <span>{voiceToast.text}</span>
              </div>
            </div>
          )}

          {/* Attached Photo Thumbnails & File Chips */}
          {hasAttachments && (
            <div className="animate-message-in mb-2 flex flex-wrap items-center gap-2 px-1">
              {attachedImages.map((img) => (
                <div
                  key={img.id}
                  className="group relative flex items-center gap-2 overflow-hidden rounded-2xl border border-white/18 bg-white/[0.08] p-1 pr-2.5 backdrop-blur-xl"
                >
                  <img
                    src={img.dataUrl}
                    alt={img.name}
                    className="h-10 w-10 rounded-xl object-cover"
                  />
                  <div className="flex flex-col leading-tight">
                    <span className="max-w-[120px] truncate text-[12px] font-semibold text-white">
                      {img.name}
                    </span>
                    <span className="text-[10.5px] text-sky-300/90">
                      Qwen Vision
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachedImages((prev) =>
                        prev.filter((i) => i.id !== img.id)
                      )
                    }
                    aria-label={`Remove ${img.name}`}
                    className="ml-1 flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-zinc-300 transition hover:bg-white/25 hover:text-white"
                  >
                    ×
                  </button>
                </div>
              ))}

              {attachedFiles.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center gap-2 rounded-full border border-white/18 bg-white/[0.08] py-1.5 pl-3 pr-2 backdrop-blur-xl"
                >
                  <svg className="h-3.5 w-3.5 text-sky-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" strokeLinejoin="round" />
                    <path d="M14 2v6h6" />
                  </svg>
                  <span className="max-w-[150px] truncate text-[12px] font-semibold text-white">
                    {f.name}
                  </span>
                  <span className="text-[10.5px] text-zinc-400">
                    {formatBytes(f.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachedFiles((prev) =>
                        prev.filter((x) => x.id !== f.id)
                      )
                    }
                    aria-label={`Remove ${f.name}`}
                    className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-zinc-300 transition hover:bg-white/25 hover:text-white"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Active luminous halo behind composer */}
          {(isBusy || isVoiceActive) && (
            <div
              aria-hidden="true"
              className="animate-composer-halo pointer-events-none absolute -inset-1 rounded-[34px]"
              style={{
                background:
                  voiceState === "recording"
                    ? "linear-gradient(90deg, rgba(251,113,133,0.48), rgba(251,146,60,0.42), rgba(56,189,248,0.34))"
                    : "linear-gradient(90deg, rgba(251,146,60,0.38), rgba(56,189,248,0.45), rgba(255,255,255,0.28))",
              }}
            />
          )}

          <form
            onSubmit={handleFormSubmit}
            className="glass-panel relative flex items-center gap-1.5 rounded-[30px] p-2 sm:gap-2 sm:p-2.5"
          >
            {voiceState === "recording" || voiceState === "transcribing" ? (
              <VoiceRecorderBar
                language={voiceLang}
                onTranscribed={handleTranscribedText}
                onError={handleVoiceError}
                onStateChange={handleVoiceStateChange}
              />
            ) : (
              <>
                {/* Attach photo, audio, or file pill */}
                <button
                  type="button"
                  disabled={isBusy || voiceState === "uploading"}
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach photo, audio, or file"
                  aria-label="Attach photo, audio, or file"
                  className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition hover:border-white/25 hover:bg-white/[0.11] hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85">
                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>

                {/* Live Camera pill */}
                <button
                  type="button"
                  disabled={isBusy || voiceState === "uploading"}
                  onClick={() => setCameraOpen(true)}
                  title="Open camera to analyze a photo"
                  aria-label="Open camera to analyze a photo"
                  className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition hover:border-orange-300/40 hover:bg-orange-400/12 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85">
                    <circle cx="12" cy="13" r="3" />
                    <path d="M20 7h-3l-2-2H9L7 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z" />
                  </svg>
                </button>

                {/* Input well */}
                <div className="glass-input-well flex flex-1 items-center gap-2 rounded-full px-4 py-2.5 sm:px-5">
                  {voiceState === "uploading" ? (
                    <span className="thinking-shimmer-text text-[14px] font-semibold">
                      Transcribing audio…
                    </span>
                  ) : (
                    <input
                      ref={inputRef}
                      type="text"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={
                        hasAttachments
                          ? `Ask ${effectiveModelLabel} about attachment...`
                          : `Ask ${activeModel.label}, speak, or drop a file...`
                      }
                      aria-label="Message Orbito GPT"
                      className="w-full bg-transparent text-[15px] text-white placeholder-zinc-400/80 outline-none"
                      autoComplete="off"
                    />
                  )}
                </div>

                {/* Microphone Voice -> Text pill */}
                <button
                  type="button"
                  disabled={isBusy || voiceState === "uploading"}
                  onClick={() => setVoiceState("recording")}
                  title="Record voice and convert to text (Whisper)"
                  aria-label="Record voice to text"
                  className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border border-white/14 bg-white/[0.06] text-zinc-200 transition hover:border-sky-300/45 hover:bg-sky-400/15 hover:text-white hover:shadow-[0_0_20px_rgba(56,189,248,0.28)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <rect x="9" y="3" width="6" height="11" rx="3" />
                    <path d="M5 11a7 7 0 0014 0M12 18v3" strokeLinecap="round" />
                  </svg>
                </button>

                {isBusy ? (
                  <button
                    type="button"
                    onClick={stopStreamingImmediately}
                    aria-label="Stop response"
                    className="white-glow-pill inline-flex h-[44px] shrink-0 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold sm:px-5"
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
                    disabled={
                      (!input.trim() && !hasAttachments) ||
                      voiceState === "uploading"
                    }
                    className="white-glow-pill inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none sm:px-5"
                  >
                    <span className="hidden sm:inline">Send</span>
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M12 19V5M6 11l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                )}
              </>
            )}
          </form>

          {/* Compact footer with Whisper voice language pills */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 text-[11.5px] font-medium tracking-wide text-zinc-500">
            <span>Whisper STT · Qwen Vision · File Q&amp;A</span>
            <span className="text-white/20">·</span>
            <div
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-0.5"
              role="group"
              aria-label="Voice recognition language"
            >
              {VOICE_LANGS.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setVoiceLang(lang.code)}
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition ${
                    voiceLang === lang.code
                      ? "bg-white/16 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-1 text-center text-[11px] font-medium tracking-wide text-zinc-500/85">
            created by P.S.
          </p>
        </div>
      </footer>
    </div>
  );
}
