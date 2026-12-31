"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

type VoiceRecorderBarProps = {
  onTranscribed: (text: string) => void;
  onError: (msg: string) => void;
  onStateChange: (state: "idle" | "recording" | "transcribing") => void;
  language: string;
};

const BAR_COUNT = 22;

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
 * Live audio-reactive waveform recorder powered by MediaRecorder + Web Audio
 * AnalyserNode, uploading straight to Groq Whisper (/api/transcribe).
 */
export function VoiceRecorderBar({
  onTranscribed,
  onError,
  onStateChange,
  language,
}: VoiceRecorderBarProps) {
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() =>
    Array.from({ length: BAR_COUNT }, () => 0.14)
  );
  const [status, setStatus] = useState<"recording" | "transcribing">("recording");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const mimeRef = useRef<string>("audio/webm");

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

  const transcribeBlob = useCallback(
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
        if (language && language !== "auto") {
          form.append("language", language);
        }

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
    let active = true;
    cancelledRef.current = false;

    async function startRecording() {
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

        // Live waveform visualizer using Web Audio AnalyserNode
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
              const val = dataArray[binIdx] / 255;
              // Add subtle gentle floor so idle mic feels alive
              next.push(Math.max(0.14, Math.min(1, val * 1.15)));
            }
            setLevels(next);
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        } catch {
          // Visualizer optional if AudioContext blocked
        }

        const chosenMime = pickMimeType();
        mimeRef.current = chosenMime || "audio/webm";
        const recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);

        chunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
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
            onError("Recording was too short. Please hold/speak a moment longer.");
            onStateChange("idle");
            return;
          }
          void transcribeBlob(blob);
        };

        recorder.start(200);
        mediaRecorderRef.current = recorder;
        onStateChange("recording");

        const startedAt = Date.now();
        timerRef.current = window.setInterval(() => {
          setElapsed(Math.floor((Date.now() - startedAt) / 1000));
        }, 250);
      } catch (err) {
        cleanupMedia();
        const name = (err as Error)?.name;
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          onError(
            "Microphone permission denied. Allow mic access in your browser address bar and try again."
          );
        } else if (name === "NotFoundError") {
          onError("No microphone found. Connect a mic or upload an audio file.");
        } else {
          onError("Could not access microphone. Try uploading an audio file instead.");
        }
        onStateChange("idle");
      }
    }

    void startRecording();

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
  }, [cleanupMedia, onError, onStateChange, transcribeBlob]);

  function handleCancel() {
    cancelledRef.current = true;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      cleanupMedia();
      onStateChange("idle");
    }
  }

  function handleFinish() {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === "recording") {
      rec.stop();
    }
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
            <svg
              className="h-3.5 w-3.5 text-sky-200"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0014 0M12 18v3" strokeLinecap="round" />
            </svg>
          </span>
          <span className="thinking-shimmer-text text-[14px] font-semibold">
            Transcribing with Whisper…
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
      {/* Cancel pill */}
      <button
        type="button"
        onClick={handleCancel}
        aria-label="Cancel voice recording"
        className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full border border-white/14 bg-white/[0.06] text-zinc-300 transition hover:border-white/28 hover:bg-white/[0.12] hover:text-white active:scale-95"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
        </svg>
      </button>

      {/* Live audio-reactive waveform well */}
      <div className="glass-input-well flex flex-1 items-center gap-3 overflow-hidden rounded-full px-4 py-2.5">
        <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.9)]" />
        </span>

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

        <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-zinc-200">
          {formatTimer(elapsed)}
        </span>
      </div>

      {/* Done / Transcribe pill */}
      <button
        type="button"
        onClick={handleFinish}
        aria-label="Finish recording and transcribe"
        className="white-glow-pill inline-flex h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-full px-5 text-[14px] font-semibold"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
          <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="hidden sm:inline">Done</span>
      </button>
    </div>
  );
}
