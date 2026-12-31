import { NextResponse } from "next/server";

const GROQ_TTS_URL = "https://api.groq.com/openai/v1/audio/speech";
const ALLOWED_VOICES = new Set([
  "autumn",
  "diana",
  "hannah",
  "austin",
  "daniel",
  "troy",
]);

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Missing GROQ_API_KEY." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const rawText = typeof body?.text === "string" ? body.text.trim() : "";
    if (!rawText) {
      return NextResponse.json(
        { error: "Text is required for speech." },
        { status: 400 }
      );
    }

    // Strip markdown symbols and cap at Orpheus's 200-char per-request limit
    const clean = rawText
      .replace(/```[\s\S]*?```/g, " code snippet omitted. ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/[*_~#>]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 195);

    if (!clean) {
      return NextResponse.json(
        { error: "No speakable text found." },
        { status: 400 }
      );
    }

    const voice =
      typeof body?.voice === "string" && ALLOWED_VOICES.has(body.voice)
        ? body.voice
        : "autumn";

    const upstream = await fetch(GROQ_TTS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "canopylabs/orpheus-v1-english",
        voice,
        input: clean,
        response_format: "wav",
      }),
    });

    if (!upstream.ok) {
      const errData = await upstream.json().catch(() => null);
      const msg =
        errData?.error?.message ||
        `TTS failed (HTTP ${upstream.status}).`;
      console.error("Orbito GPT TTS Error:", upstream.status, msg);
      return NextResponse.json({ error: msg }, { status: upstream.status });
    }

    const wav = await upstream.arrayBuffer();
    return new Response(wav, {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Orbito GPT TTS Error:", error);
    return NextResponse.json(
      { error: "Could not synthesize speech." },
      { status: 500 }
    );
  }
}
