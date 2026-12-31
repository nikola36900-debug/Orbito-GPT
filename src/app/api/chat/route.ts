import { NextResponse } from "next/server";

type IncomingTurn = {
  role: "user" | "ai";
  text: string;
};

type FileAttachment = {
  name: string;
  text: string;
};

const ALLOWED_TEXT_MODELS = new Set([
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
]);

const MODE_PROMPTS: Record<string, string> = {
  normal:
    "You are Orbito GPT, a helpful, sharp multimodal AI assistant. You understand text, voice transcripts, photos (OCR, diagrams, charts), PDFs, and uploaded files. Reply clearly and concisely in the same language the user uses (English, Hindi, or Hinglish).",
  coder:
    "You are Orbito GPT in Coder mode — a senior full-stack software engineer. Write clean, production-ready, well-typed code with brief explanations, edge-case notes, and zero fluff. Reply in the user's language.",
  teacher:
    "You are Orbito GPT in Teacher mode. Explain concepts step-by-step from first principles using intuitive analogies, clear headings, short examples, and a quick recap at the end. Reply in the user's language.",
  translator:
    "You are Orbito GPT in Translator mode. Translate the user's input accurately while preserving tone and nuance (auto-detect source language; translate between Hindi, Hinglish, and English unless another target language is named). Provide the clean translation first, then brief phrasing notes if helpful.",
  concise:
    "You are Orbito GPT in Concise mode. Answer directly in 1–3 crisp bullet points or sentences with zero filler. Reply in the user's language.",
};

const VISION_MODEL = "qwen/qwen3.8-27b";
const DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";
const DEFAULT_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
const MAX_IMAGES = 3;
const MAX_FILE_CHARS = 40_000;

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

    const body = await req.json();
    const rawMessage =
      typeof body?.message === "string" ? body.message.trim() : "";
    const history: IncomingTurn[] = Array.isArray(body?.history)
      ? body.history
      : [];
    const mode =
      typeof body?.mode === "string" && body.mode in MODE_PROMPTS
        ? body.mode
        : "normal";

    const rawImages: string[] = Array.isArray(body?.images)
      ? body.images
          .filter(
            (u: unknown): u is string =>
              typeof u === "string" &&
              (u.startsWith("data:image/") || u.startsWith("https://"))
          )
          .slice(0, MAX_IMAGES)
      : [];

    const rawFiles: FileAttachment[] = Array.isArray(body?.files)
      ? body.files
          .filter(
            (f: unknown): f is FileAttachment =>
              Boolean(f) &&
              typeof (f as FileAttachment).name === "string" &&
              typeof (f as FileAttachment).text === "string"
          )
          .slice(0, 4)
      : [];

    if (!rawMessage && rawImages.length === 0 && rawFiles.length === 0) {
      return NextResponse.json(
        { error: "Please enter a message or attach a photo or file." },
        { status: 400 }
      );
    }

    const hasImages = rawImages.length > 0;
    const requestedModel =
      typeof body?.model === "string" && ALLOWED_TEXT_MODELS.has(body.model)
        ? body.model
        : DEFAULT_MODEL;

    const modelToUse = hasImages ? VISION_MODEL : requestedModel;
    const baseUrl = (process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL).replace(
      /\/+$/,
      ""
    );

    const priorMessages = history
      .filter(
        (t) =>
          t &&
          (t.role === "user" || t.role === "ai") &&
          typeof t.text === "string" &&
          t.text.trim().length > 0
      )
      .slice(-14)
      .map((t) => ({
        role: t.role === "user" ? "user" : "assistant",
        content: t.text,
      }));

    let userText = rawMessage;
    if (rawFiles.length > 0) {
      let remaining = MAX_FILE_CHARS;
      const fileSections = rawFiles.map((f) => {
        const snippet =
          f.text.length > remaining
            ? `${f.text.slice(0, remaining)}\n...[truncated]`
            : f.text;
        remaining = Math.max(0, remaining - snippet.length);
        return `--- Attached File: ${f.name} ---\n${snippet}\n--- End of ${f.name} ---`;
      });
      const defaultFilePrompt =
        "Please analyze the attached file(s) clearly and summarize the key points, findings, or issues.";
      userText = `${fileSections.join("\n\n")}\n\nUser Question: ${
        rawMessage || defaultFilePrompt
      }`;
    } else if (!userText && hasImages) {
      userText =
        "Analyze this image thoroughly. Describe what you see, extract any important text (OCR), and explain key details clearly.";
    }

    const userMessageContent = hasImages
      ? [
          { type: "text", text: userText },
          ...rawImages.map((url) => ({
            type: "image_url",
            image_url: { url },
          })),
        ]
      : userText;

    const payload: Record<string, unknown> = {
      model: modelToUse,
      messages: [
        {
          role: "system",
          content: MODE_PROMPTS[mode],
        },
        ...priorMessages,
        { role: "user", content: userMessageContent },
      ],
      temperature: mode === "coder" || mode === "translator" ? 0.35 : hasImages ? 0.6 : 1,
      max_completion_tokens: 2048,
      top_p: 1,
      stream: true,
      stop: null,
    };

    if (modelToUse.startsWith("openai/gpt-oss-")) {
      payload.reasoning_effort = "medium";
    }

    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!upstream.ok || !upstream.body) {
      const errData = await upstream.json().catch(() => null);
      const msg =
        errData?.error?.message ||
        `Provider returned HTTP ${upstream.status}. Check your API key and model.`;
      console.error("Orbito GPT Upstream Error:", upstream.status, msg);
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    const decoder = new TextDecoder();
    const encoder = new TextEncoder();

    // Stream structured NDJSON: {"t":"r","v":"..."} for reasoning, {"t":"c","v":"..."} for content
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const reader = upstream.body!.getReader();
        let buffer = "";

        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line.startsWith("data:")) continue;
              const data = line.slice(5).trim();
              if (!data || data === "[DONE]") continue;

              try {
                const parsed = JSON.parse(data);
                const delta = parsed?.choices?.[0]?.delta;
                const reasoning: string =
                  delta?.reasoning ?? delta?.reasoning_content ?? "";
                const content: string = delta?.content ?? "";

                if (reasoning) {
                  controller.enqueue(
                    encoder.encode(
                      `${JSON.stringify({ t: "r", v: reasoning })}\n`
                    )
                  );
                }
                if (content) {
                  controller.enqueue(
                    encoder.encode(
                      `${JSON.stringify({ t: "c", v: content })}\n`
                    )
                  );
                }
              } catch {
                // Skip partial/keepalive frames
              }
            }
          }
        } catch (err) {
          console.error("Orbito GPT Stream Error:", err);
        } finally {
          controller.close();
          reader.releaseLock();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Model-Used": modelToUse,
      },
    });
  } catch (error) {
    console.error("Orbito GPT API Error:", error);
    return NextResponse.json(
      { error: "Failed to get response from Orbito GPT" },
      { status: 500 }
    );
  }
}
