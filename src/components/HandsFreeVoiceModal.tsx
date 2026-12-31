"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { OrbitoLogo } from "./OrbitoLogo";
import { speakText, stopSpeaking } from "@/lib/ttsPlayer";

type HandsFreeState = "listening" | "transcribing" | "thinking" | "speaking" | "error";

type HandsFreeVoiceModalProps = {
  model: string;
  mode: string;
  language: string;
  ttsVoice: string;
  onTurnComplete: (userText: string, aiText: string) => void;
  onClose: () => void;
};

/**
 * Hands-free voice conversation loop:
 * Auto-listen (Web Audio silence detection) -> Groq Whisper -> Streaming reply -> Orpheus TTS -> Loop!
 */
export function HandsFreeVoiceModal({
  model,
  mode,
  language,
  ttsVoice,
  onTurnComplete,
  onClose,
}: HandsFreeVoiceModalProps) {
  const [state, setState] = useState<HandsFreeState>("listening");
  const [volume, setVolume] = useState(0.15);
  const [caption, setCaption] = useState("Listening… speak naturally");
  const [subtext, setSubtext] = useState("Tap the orb anytime to send immediately");

  const closedRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const historyRef = useRef<{ role: "user" | "ai"; text: string }[]>([]);

  const cleanupRecording = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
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

  const stopAll = useCallback(() => {
    closedRef.current = true;
    stopSpeaking();
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    cleanupRecording();
  }, [cleanupRecording]);

  const startLoop = useCallback(async () => {
    if (closedRef.current) return;
    setState("listening");
    setCaption("Listening… speak naturally");
    setSubtext("Pause briefly when done or tap the orb to send");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (closedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      // Simple energy-based Voice Activity Detection (auto-stop after ~1.3s silence once speech occurred)
      let heardSpeech = false;
      let lastLoud = Date.now();
      const startedAt = Date.now();

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (closedRef.current || rec.state !== "recording") return;
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / buf.length);
          setVolume(Math.min(1, Math.max(0.12, rms * 6)));

          if (rms > 0.045) {
            heardSpeech = true;
            lastLoud = Date.now();
          } else if (
            heardSpeech &&
            Date.now() - lastLoud > 1350 &&
            Date.now() - startedAt > 1200
          ) {
            rec.stop();
            return;
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Fallback: manual tap orb to stop
      }

      rec.onstop = async () => {
        cleanupRecording();
        if (closedRef.current) return;
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 600) {
          void startLoop();
          return;
        }

        // 1. Whisper transcribe
        setState("transcribing");
        setCaption("Transcribing…");
        setSubtext("Groq Whisper v3 Turbo");
        setVolume(0.25);

        let userText = "";
        try {
          const ext = blob.type.includes("mp4") ? "m4a" : "webm";
          const form = new FormData();
          form.append("audio", new File([blob], `live-${Date.now()}.${ext}`, { type: blob.type }));
          if (language && language !== "auto") form.append("language", language);

          const tRes = await fetch("/api/transcribe", { method: "POST", body: form });
          const tData = await tRes.json().catch(() => null);
          userText = tData?.text?.trim() || "";
        } catch {
          // retry loop
        }
        if (closedRef.current) return;
        if (!userText) {
          void startLoop();
          return;
        }

        // 2. Stream AI reply (consume NDJSON)
        setState("thinking");
        setCaption(userText);
        setSubtext("Thinking…");

        let aiReply = "";
        try {
          const cRes = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: userText,
              history: historyRef.current.slice(-10),
              model,
              mode,
            }),
          });

          if (cRes.ok && cRes.body) {
            const reader = cRes.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            while (!closedRef.current) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";
              for (const l of lines) {
                if (!l.trim()) continue;
                try {
                  const obj = JSON.parse(l);
                  if (obj.t === "c" && obj.v) aiReply += obj.v;
                } catch {
                  // ignore
                }
              }
            }
          }
        } catch {
          aiReply = "Sorry, I had trouble reaching the model.";
        }

        if (closedRef.current) return;
        if (aiReply.trim()) {
          historyRef.current = [
            ...historyRef.current,
            { role: "user", text: userText },
            { role: "ai", text: aiReply },
          ];
          onTurnComplete(userText, aiReply);

          // 3. Speak reply aloud
          setState("speaking");
          setCaption(aiReply.length > 140 ? `${aiReply.slice(0, 140)}…` : aiReply);
          setSubtext("Speaking · Orpheus Voice (tap orb to interrupt)");
          setVolume(0.55);
          await speakText(aiReply, ttsVoice);
        }

        if (!closedRef.current) {
          void startLoop();
        }
      };

      rec.start(200);
    } catch {
      setState("error");
      setCaption("Microphone access needed");
      setSubtext("Allow microphone permission in your browser and retry.");
    }
  }, [cleanupRecording, language, mode, model, onTurnComplete, ttsVoice]);

  useEffect(() => {
    closedRef.current = false;
    void startLoop();
    return () => stopAll();
  }, [startLoop, stopAll]);

  function handleOrbClick() {
    if (state === "listening") {
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.stop();
      }
    } else if (state === "speaking") {
      stopSpeaking();
      void startLoop();
    } else if (state === "error") {
      void startLoop();
    }
  }

  const orbGlow =
    state === "listening"
      ? "rgba(251, 113, 133, 0.45)"
      : state === "speaking"
        ? "rgba(56, 189, 248, 0.55)"
        : "rgba(251, 146, 60, 0.42)";

  return (
    <div
      className="no-print fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#040406]/88 p-6 backdrop-blur-2xl"
      role="dialog"
      aria-modal="true"
      aria-label="Hands-free voice conversation"
    >
      <div className="mb-4 glass-pill inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-200">
        <span
          className={`h-2 w-2 rounded-full ${
            state === "listening"
              ? "bg-rose-400 animate-pulse"
              : state === "speaking"
                ? "bg-sky-300 animate-pulse"
                : "bg-amber-300 animate-pulse"
          }`}
        />
        <span>Live Voice · {state}</span>
      </div>

      {/* Reactive glowing Orbito Orb */}
      <button
        type="button"
        onClick={handleOrbClick}
        aria-label="Interact with voice orb"
        className="animate-voice-orb relative my-8 flex h-44 w-44 items-center justify-center rounded-full border border-white/25 transition-transform duration-150 focus:outline-none"
        style={{
          transform: `scale(${1 + volume * 0.22})`,
          background: `radial-gradient(circle at 35% 30%, rgba(255,255,255,0.28), ${orbGlow} 55%, rgba(8,10,16,0.92) 100%)`,
          boxShadow: `0 0 ${45 + volume * 60}px ${orbGlow}, 0 0 110px ${orbGlow} inset`,
        }}
      >
        <OrbitoLogo size={68} animated={state === "thinking" || state === "transcribing"} />
      </button>

      <div className="max-w-lg text-center">
        <p className="text-[20px] font-semibold leading-snug text-white">
          {caption}
        </p>
        <p className="mt-2 text-[13px] text-zinc-400">{subtext}</p>
      </div>

      <button
        type="button"
        onClick={() => {
          stopAll();
          onClose();
        }}
        className="glass-pill mt-10 inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-[14px] font-semibold text-white hover:bg-rose-500/20 hover:border-rose-400/40"
      >
        <span>End Live Voice</span>
      </button>
    </div>
  );
}
