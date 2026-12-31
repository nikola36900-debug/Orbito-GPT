import { NextResponse } from "next/server";

const GROQ_TRANSCRIBE_URL =
  "https://api.groq.com/openai/v1/audio/transcriptions";
const MAX_BYTES = 24 * 1024 * 1024; // 24 MB safety limit
const ALLOWED_STT_MODELS = new Set([
  "whisper-large-v3-turbo",
  "whisper-large-v3",
]);

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Missing GROQ_API_KEY. Add it to .env.local (or Vercel Environment Variables) and restart.",
        },
        { status: 500 }
      );
    }

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json(
        { error: "Invalid audio upload. Please record or attach a valid audio file." },
        { status: 400 }
      );
    }
    const audio = form.get("audio") ?? form.get("file");

    if (!(audio instanceof File) || audio.size === 0) {
      return NextResponse.json(
        { error: "No audio recording received. Please try again." },
        { status: 400 }
      );
    }

    if (audio.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Audio file is too large (max 24 MB)." },
        { status: 400 }
      );
    }

    const requestedModel = form.get("model");
    const model =
      typeof requestedModel === "string" &&
      ALLOWED_STT_MODELS.has(requestedModel)
        ? requestedModel
        : "whisper-large-v3-turbo";

    const language = form.get("language");

    const baseUrl = (
      process.env.OPENAI_BASE_URL || "https://api.groq.com/openai/v1"
    ).replace(/\/+$/, "");
    const endpoint = baseUrl.includes("api.groq.com")
      ? GROQ_TRANSCRIBE_URL
      : `${baseUrl}/audio/transcriptions`;

    // Ensure Groq always receives a valid filename with audio extension
    const rawName = audio.name || "recording.webm";
    const safeName = /\.(webm|mp4|m4a|mp3|wav|ogg|flac|mpeg|mpga)$/i.test(
      rawName
    )
      ? rawName
      : "recording.webm";

    const outbound = new FormData();
    outbound.append("file", audio, safeName);
    outbound.append("model", model);
    outbound.append("response_format", "json");
    outbound.append("temperature", "0");
    if (
      typeof language === "string" &&
      language.trim() &&
      language !== "auto"
    ) {
      outbound.append("language", language.trim());
    }

    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: outbound,
    });

    const data = await upstream.json().catch(() => null);

    if (!upstream.ok) {
      const msg =
        data?.error?.message ||
        `Transcription failed (HTTP ${upstream.status}).`;
      console.error("Orbito GPT Whisper Error:", upstream.status, msg);
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    const text = typeof data?.text === "string" ? data.text.trim() : "";
    if (!text) {
      return NextResponse.json(
        { error: "No clear speech detected. Please speak a bit closer and try again." },
        { status: 422 }
      );
    }

    return NextResponse.json({ text, model });
  } catch (error) {
    console.error("Orbito GPT Transcribe Error:", error);
    return NextResponse.json(
      { error: "Could not transcribe audio. Please try again." },
      { status: 500 }
    );
  }
}
