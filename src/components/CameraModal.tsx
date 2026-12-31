"use client";

import React, { useEffect, useRef, useState } from "react";

type CameraModalProps = {
  onCapture: (dataUrl: string, name: string) => void;
  onClose: () => void;
};

/**
 * Sleek frosted glass live camera snapshot modal for instant Qwen Vision photo analysis.
 */
export function CameraModal({ onCapture, onClose }: CameraModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    setError(null);
    setReady(false);

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera is not supported in this browser.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setReady(true);
        }
      } catch (err) {
        const name = (err as Error)?.name;
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setError("Camera permission denied. Allow camera access and try again.");
        } else {
          setError("Could not start camera. Try uploading a photo instead.");
        }
      }
    }

    void start();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [facing]);

  function handleSnap() {
    const video = videoRef.current;
    if (!video || !ready) return;
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth || 1, video.videoHeight || 1));
    const w = Math.max(1, Math.round((video.videoWidth || 640) * scale));
    const h = Math.max(1, Math.round((video.videoHeight || 480) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
    onCapture(dataUrl, `camera-${Date.now()}.jpg`);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label="Live camera photo capture"
    >
      <div className="glass-panel flex w-full max-w-lg flex-col overflow-hidden rounded-[28px]">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-sky-300 shadow-[0_0_10px_rgba(125,211,252,0.9)]" />
            <span className="text-[14.5px] font-semibold text-white">
              Live Camera · Photo Analyzer
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-zinc-300 transition hover:bg-white/[0.14] hover:text-white"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
          {error ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-[14px] text-rose-200">
              <span>{error}</span>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <button
            type="button"
            onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
            className="glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium text-zinc-200"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
              <path d="M20 7h-3l-2-2H9L7 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z" />
              <path d="M9 13a3 3 0 015.2-2M15 13a3 3 0 01-5.2 2" strokeLinecap="round" />
            </svg>
            <span>Flip</span>
          </button>

          <button
            type="button"
            disabled={!ready || Boolean(error)}
            onClick={handleSnap}
            className="white-glow-pill inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-45"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
              <circle cx="12" cy="12" r="3.5" />
              <path d="M20 7h-3l-2-2H9L7 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z" />
            </svg>
            <span>Capture Photo</span>
          </button>
        </div>
      </div>
    </div>
  );
}
