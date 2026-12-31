"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  TinyAsrTranscript,
  ensureTinyAsrReady,
  openTinyAsrMic,
  pushTinyAsrAudio,
  startTinyAsrSession,
  stopTinyAsrSession,
} from "@/lib/tinyasrEngine";

export type SttEngine = "live" | "tinyasr" | "whisper";

type VoiceRecorderBarProps = {
  engine: SttEngine;
  onLiveText?: (text: string) => void;
  onTranscribed: (text: string) => void;
  onError: (msg: string) => void;
  onStateChange: (state: "idle" | "recording" | "transcribing") => void;
  language: string;
};

type SpeechRecEvent = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
};

type SpeechRecInstance = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const BAR_COUNT = 20;

function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

function extFromMime(mime: string): string {
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  return "webm";
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/**
 * Triple-engine voice recorder pill:
 * - `live`: Instant zero-download browser SpeechRecognition (`interimResults: true`) — words appear live AS you speak!
 * - `tinyasr`: On-device WebAssembly streaming ASR (live words + high-accuracy second-pass!)
 * - `whisper`: Groq cloud Whisper v3 Turbo (batch upload after Done)
 */
export function VoiceRecorderBar({
  engine,
  onLiveText,
  onTranscribed,
  onError,
  onStateChange,
  language,
}: VoiceRecorderBarProps) {
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() =>
    Array.from({ length: BAR_COUNT }, () => 0.14)
  );
  const [status, setStatus] = useState<
    "downloading" | "recording" | "transcribing"
  >(engine === "tinyasr" ? "downloading" : "recording");
  const [dlLabel, setDlLabel] = useState("Loading TinyASR…");
  const [dlPct, setDlPct] = useState(0);
  const [liveText, setLiveText] = useState("");

  const cancelledRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  // Live Web Speech API refs
  const speechRecRef = useRef<SpeechRecInstance | null>(null);
  const liveFinalRef = useRef("");
  const liveInterimRef = useRef("");
  const finishingRef = useRef(false);

  // Whisper refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeRef = useRef<string>("audio/webm");

  // TinyASR refs
  const transcriptRef = useRef<TinyAsrTranscript>(new TinyAsrTranscript());
  const tinyActiveRef = useRef(false);

  const cleanupMedia = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  // 1. Instant Browser Live Speech Recognition (`interimResults: true`)
  useEffect(() => {
    if (engine !== "live") return;
    let active = true;
    cancelledRef.current = false;
    finishingRef.current = false;
    liveFinalRef.current = "";
    liveInterimRef.current = "";
    setLiveText("");

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      onError(
        "Live browser dictation isn't supported in this browser. Switch to TinyASR or Whisper below!"
      );
      onStateChange("idle");
      return;
    }

    try {
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang =
        language === "hi"
          ? "hi-IN"
          : language === "en"
            ? "en-US"
            : navigator.language || "en-US";

      rec.onresult = (ev) => {
        if (!active || cancelledRef.current) return;
        let finalSeg = "";
        let interimSeg = "";
        for (let i = 0; i < ev.results.length; i++) {
          const piece = ev.results[i][0]?.transcript || "";
          if (ev.results[i].isFinal) {
            finalSeg += piece;
          } else {
            interimSeg += piece;
          }
        }
        liveFinalRef.current = finalSeg.trim();
        liveInterimRef.current = interimSeg.trim();
        const combined = `${liveFinalRef.current} ${liveInterimRef.current}`.trim();
        setLiveText(combined);
        onLiveText?.(combined);
      };

      rec.onerror = (ev) => {
        if (!active || cancelledRef.current) return;
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          onError("Microphone permission denied. Allow mic access and try again.");
          onStateChange("idle");
        } else if (ev.error === "no-speech") {
          // Wait quietly while user breathes
        } else if (ev.error === "network") {
          onError("Browser live speech lost network. Switch to TinyASR (offline)!");
          onStateChange("idle");
        }
      };

      rec.onend = () => {
        if (!active) return;
        if (cancelledRef.current) {
          onStateChange("idle");
          return;
        }
        if (finishingRef.current) {
          const finalText = `${liveFinalRef.current} ${liveInterimRef.current}`.trim();
          onLiveText?.("");
          if (!finalText) {
            onError("No speech detected. Speak closer and try again.");
          } else {
            onTranscribed(finalText);
          }
          onStateChange("idle");
          return;
        }
        // Keep listening continuously on Chrome/Android if stopped automatically after pause
        try {
          rec.start();
        } catch {
          // ignore if already started
        }
      };

      rec.start();
      speechRecRef.current = rec;
      setStatus("recording");
      onStateChange("recording");

      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        setElapsed(Math.floor((Date.now() - startedAt) / 1000));
      }, 250);
    } catch {
      onError("Could not start live speech recognition. Try TinyASR or Whisper.");
      onStateChange("idle");
    }

    return () => {
      active = false;
      cancelledRef.current = true;
      onLiveText?.("");
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // ignore
        }
        speechRecRef.current = null;
      }
      cleanupMedia();
    };
  }, [cleanupMedia, engine, language, onError, onLiveText, onStateChange, onTranscribed]);

  // 2. TinyASR On-Device WebAssembly streaming lifecycle
  useEffect(() => {
    if (engine !== "tinyasr") return;
    let active = true;
    cancelledRef.current = false;
    tinyActiveRef.current = false;
    transcriptRef.current.reset();
    setLiveText("");

    async function bootTinyAsr() {
      try {
        setStatus("downloading");
        const pack = await ensureTinyAsrReady(language, (label, pct) => {
          if (!active) return;
          setDlLabel(label);
          setDlPct(pct);
        });
        if (!active || cancelledRef.current) return;

        await startTinyAsrSession(pack, (events) => {
          if (!active) return;
          transcriptRef.current.apply(events);
          const t = transcriptRef.current.text();
          setLiveText(t);
          onLiveText?.(t);
        });

        const { stream, ctx } = await openTinyAsrMic(
          (pcm) => {
            if (!active || cancelledRef.current) return;
            pushTinyAsrAudio(pcm);
          },
          (lv) => {
            if (!active) return;
            setLevels((prev) => [...prev.slice(1), lv]);
          }
        );

        if (!active || cancelledRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          void ctx.close().catch(() => {});
          await stopTinyAsrSession();
          return;
        }

        streamRef.current = stream;
        audioCtxRef.current = ctx;
        tinyActiveRef.current = true;
        setStatus("recording");
        onStateChange("recording");

        const startedAt = Date.now();
        timerRef.current = window.setInterval(() => {
          setElapsed(Math.floor((Date.now() - startedAt) / 1000));
        }, 250);
      } catch (err) {
        cleanupMedia();
        const name = (err as Error)?.name;
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          onError("Microphone permission denied. Allow mic access and try again.");
        } else {
          onError(
            `TinyASR error: ${(err as Error)?.message || "Could not start."} Try Live or Whisper.`
          );
        }
        onStateChange("idle");
      }
    }

    void bootTinyAsr();

    return () => {
      active = false;
      cancelledRef.current = true;
      onLiveText?.("");
      cleanupMedia();
      if (tinyActiveRef.current) {
        tinyActiveRef.current = false;
        void stopTinyAsrSession();
      }
    };
  }, [cleanupMedia, engine, language, onError, onLiveText, onStateChange]);

  // 3. Groq Whisper cloud recording lifecycle
  const transcribeWhisperBlob = useCallback(
    async (blob: Blob) => {
      setStatus("transcribing");
      onStateChange("transcribing");
      try {
        const ext = extFromMime(blob.type || mimeRef.current);
        const file = new File([blob], `voice-${Date.now()}.${ext}`, {
          type: blob.type || mimeRef.current || "audio/webm",
        });
        const form = new FormData();
        form.append("audio", file);
        if (language && language !== "auto") form.append("language", language);

        const res = await fetch("/api/transcribe", {
          method: "POST",
          body: form,
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.text) {
          onError(data?.error || "Could not transcribe voice recording.");
        } else {
          onTranscribed(data.text);
        }
      } catch {
        onError("Network error while transcribing audio.");
      } finally {
        onStateChange("idle");
      }
    },
    [language, onError, onStateChange, onTranscribed]
  );

  useEffect(() => {
    if (engine !== "whisper") return;
    let active = true;
    cancelledRef.current = false;

    async function startWhisper() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        onError("Your browser does not support microphone recording.");
        onStateChange("idle");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          analyser.smoothingTimeConstant = 0.72;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const tick = () => {
            if (!active) return;
            analyser.getByteFrequencyData(dataArray);
            const next: number[] = [];
            for (let i = 0; i < BAR_COUNT; i++) {
              const binIdx = Math.min(
                dataArray.length - 1,
                Math.floor((i / BAR_COUNT) * (dataArray.length * 0.75))
              );
              next.push(Math.max(0.14, Math.min(1, (dataArray[binIdx] / 255) * 1.15)));
            }
            setLevels(next);
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        } catch {
          // optional visualizer
        }

        const chosenMime = pickMimeType();
        mimeRef.current = chosenMime || "audio/webm";
        const recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);

        chunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          cleanupMedia();
          if (cancelledRef.current) {
            onStateChange("idle");
            return;
          }
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || mimeRef.current,
          });
          if (blob.size < 400) {
            onError("Recording was too short. Please speak a moment longer.");
            onStateChange("idle");
            return;
          }
          void transcribeWhisperBlob(blob);
        };

        recorder.start(200);
        mediaRecorderRef.current = recorder;
        setStatus("recording");
        onStateChange("recording");

        const startedAt = Date.now();
        timerRef.current = window.setInterval(() => {
          setElapsed(Math.floor((Date.now() - startedAt) / 1000));
        }, 250);
      } catch (err) {
        cleanupMedia();
        const name = (err as Error)?.name;
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          onError("Microphone permission denied. Allow mic access and try again.");
        } else {
          onError("Could not access microphone. Try uploading an audio file.");
        }
        onStateChange("idle");
      }
    }

    void startWhisper();

    return () => {
      active = false;
      cancelledRef.current = true;
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupMedia();
    };
  }, [cleanupMedia, engine, onError, onStateChange, transcribeWhisperBlob]);

  async function handleCancel() {
    cancelledRef.current = true;
    onLiveText?.("");
    if (engine === "live") {
      cleanupMedia();
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // ignore
        }
      }
      onStateChange("idle");
      return;
    }
    if (engine === "tinyasr") {
      cleanupMedia();
      if (tinyActiveRef.current) {
        tinyActiveRef.current = false;
        await stopTinyAsrSession();
      }
      onStateChange("idle");
      return;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      cleanupMedia();
      onStateChange("idle");
    }
  }

  async function handleFinish() {
    if (engine === "live") {
      finishingRef.current = true;
      cleanupMedia();
      const rec = speechRecRef.current;
      if (rec) {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      } else {
        const finalText = `${liveFinalRef.current} ${liveInterimRef.current}`.trim();
        onLiveText?.("");
        if (finalText) onTranscribed(finalText);
        onStateChange("idle");
      }
      return;
    }
    if (engine === "tinyasr") {
      if (!tinyActiveRef.current) return;
      tinyActiveRef.current = false;
      cleanupMedia();
      setStatus("transcribing");
      onStateChange("transcribing");
      await stopTinyAsrSession();
      const finalText = transcriptRef.current.text();
      onLiveText?.("");
      if (!finalText) {
        onError("No clear speech detected. Speak closer and try again.");
      } else {
        onTranscribed(finalText);
      }
      onStateChange("idle");
      return;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === "recording") {
      rec.stop();
    }
  }

  if (status === "downloading") {
    return (
      <div className="flex w-full items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleCancel()}
          aria-label="Cancel download"
          className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border border-white/14 bg-white/[0.06] text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
        >
          ×
        </button>
        <div className="glass-input-well flex flex-1 flex-col justify-center gap-1.5 rounded-full px-4 py-2">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="thinking-shimmer-text truncate font-semibold">
              {dlLabel}
            </span>
            <span className="shrink-0 tabular-nums text-zinc-400">
              {Math.round(dlPct * 100)}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-300 via-white to-emerald-300 transition-[width] duration-150"
              style={{ width: `${Math.max(4, Math.round(dlPct * 100))}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (status === "transcribing") {
    return (
      <div className="flex flex-1 items-center justify-between gap-3 px-2 py-1">
        <div className="flex items-center gap-3">
          <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.06] ring-1 ring-white/15">
            <span
              aria-hidden="true"
              className="animate-orbito-spin absolute -inset-[2px] rounded-full"
              style={{
                background:
                  "conic-gradient(from 0deg, transparent 0deg, transparent 200deg, rgba(56,189,248,0.95) 320deg, #ffffff 355deg, transparent 360deg)",
                WebkitMask:
                  "radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 2px))",
                mask: "radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 2px))",
              }}
            />
            <svg className="h-3.5 w-3.5 text-sky-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0014 0M12 18v3" strokeLinecap="round" />
            </svg>
          </span>
          <span className="thinking-shimmer-text text-[14px] font-semibold">
            {engine === "tinyasr"
              ? "Polishing transcript…"
              : "Transcribing with Whisper…"}
          </span>
        </div>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11.5px] font-medium text-zinc-400">
          {formatTimer(elapsed)}
        </span>
      </div>
    );
  }

  return (
    <div className="flex w-full items-center gap-2.5">
      <button
        type="button"
        onClick={() => void handleCancel()}
        aria-label="Cancel voice recording"
        className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border border-white/14 bg-white/[0.06] text-zinc-300 transition hover:border-white/28 hover:bg-white/[0.12] hover:text-white active:scale-95"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
        </svg>
      </button>

      <div className="glass-input-well flex flex-1 items-center gap-3 overflow-hidden rounded-full px-4 py-2.5">
        <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.9)]" />
        </span>

        {engine !== "whisper" && liveText ? (
          <span className="flex-1 truncate text-[14.5px] font-medium text-white">
            {liveText}
          </span>
        ) : engine === "live" ? (
          <span className="flex-1 text-[14px] text-zinc-300/85">
            Listening live… speak now
          </span>
        ) : (
          <div
            className="flex h-6 flex-1 items-center justify-center gap-[3px]"
            aria-label="Live microphone waveform"
          >
            {levels.map((lv, idx) => (
              <span
                key={idx}
                className="w-[3px] rounded-full bg-gradient-to-t from-sky-300/75 via-white to-rose-200 transition-[height] duration-75"
                style={{
                  height: `${Math.max(4, Math.round(lv * 24))}px`,
                  opacity: 0.45 + lv * 0.55,
                }}
              />
            ))}
          </div>
        )}

        <span className="shrink-0 text-[12px] font-semibold tabular-nums text-zinc-200">
          {formatTimer(elapsed)}
        </span>
      </div>

      <button
        type="button"
        onClick={() => void handleFinish()}
        aria-label="Finish recording and insert text"
        className="white-glow-pill inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-semibold sm:px-5"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
          <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="hidden sm:inline">Done</span>
      </button>
    </div>
  );
}
