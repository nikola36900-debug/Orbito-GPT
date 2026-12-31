/**
 * Hybrid Neural TTS player:
 * - Uses Groq Orpheus (`canopylabs/orpheus-v1-english`) for crisp English speech,
 *   chunked cleanly at <=185 chars per request.
 * - Falls back automatically to browser `speechSynthesis` for Hindi/Devanagari
 *   text or if Orpheus is rate-limited / unavailable.
 */

let activeAudio: HTMLAudioElement | null = null;
let activeAbort: AbortController | null = null;
let cancelled = false;

export function stopSpeaking(): void {
  cancelled = true;
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = "";
    activeAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function cleanForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " code snippet shown on screen. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_~#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitIntoChunks(text: string, maxLen = 185): string[] {
  const sentences = text.match(/[^.!?]+[.!?]*/g) ?? [text];
  const chunks: string[] = [];
  let current = "";
  for (const s of sentences) {
    const piece = s.trim();
    if (!piece) continue;
    if ((current + " " + piece).trim().length <= maxLen) {
      current = (current + " " + piece).trim();
    } else {
      if (current) chunks.push(current);
      if (piece.length <= maxLen) {
        current = piece;
      } else {
        for (let i = 0; i < piece.length; i += maxLen) {
          chunks.push(piece.slice(i, i + maxLen));
        }
        current = "";
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 6); // Keep playback snappy
}

function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function speakWithBrowser(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      resolve();
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    if (hasDevanagari(text)) {
      const hiVoice = voices.find((v) => v.lang.toLowerCase().startsWith("hi"));
      if (hiVoice) utter.voice = hiVoice;
      utter.lang = "hi-IN";
    } else {
      const pref =
        voices.find((v) => /natural|neural|google.*english/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase().startsWith("en"));
      if (pref) utter.voice = pref;
      utter.lang = "en-US";
    }
    utter.rate = 1.02;
    utter.onend = () => resolve();
    utter.onerror = () => resolve();
    window.speechSynthesis.speak(utter);
  });
}

export async function speakText(
  rawText: string,
  voice = "autumn"
): Promise<void> {
  stopSpeaking();
  cancelled = false;

  const clean = cleanForSpeech(rawText);
  if (!clean) return;

  // Orpheus v1 is English-only; route Hindi/Devanagari straight to browser voice
  if (hasDevanagari(clean)) {
    await speakWithBrowser(clean);
    return;
  }

  const chunks = splitIntoChunks(clean, 185);
  for (const chunk of chunks) {
    if (cancelled) return;
    try {
      const controller = new AbortController();
      activeAbort = controller;
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: chunk, voice }),
        signal: controller.signal,
      });
      activeAbort = null;
      if (!res.ok || cancelled) {
        if (!cancelled) {
          await speakWithBrowser(chunks.slice(chunks.indexOf(chunk)).join(" "));
        }
        return;
      }

      const blob = await res.blob();
      if (cancelled) return;
      const url = URL.createObjectURL(blob);
      await new Promise<void>((resolve) => {
        const audio = new Audio(url);
        activeAudio = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          if (activeAudio === audio) activeAudio = null;
          resolve();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          if (activeAudio === audio) activeAudio = null;
          resolve();
        };
        void audio.play().catch(() => {
          URL.revokeObjectURL(url);
          if (activeAudio === audio) activeAudio = null;
          resolve();
        });
      });
    } catch {
      if (!cancelled) {
        await speakWithBrowser(clean);
      }
      return;
    }
  }
}
