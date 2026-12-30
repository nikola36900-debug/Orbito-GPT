import { NextResponse } from "next/server";

type IncomingTurn = {
  role: "user" | "ai";
  text: string;
};

const ALLOWED_MODELS = new Set([
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
]);

const DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";
const DEFAULT_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";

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
    const message: string | undefined =
      typeof body?.message === "string" ? body.message.trim() : undefined;
    const history: IncomingTurn[] = Array.isArray(body?.history)
      ? body.history
      : [];
    const requestedModel =
      typeof body?.model === "string" && ALLOWED_MODELS.has(body.model)
        ? body.model
        : DEFAULT_MODEL;

    if (!message) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 }
      );
    }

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
      .slice(-16)
      .map((t) => ({
        role: t.role === "user" ? "user" : "assistant",
        content: t.text,
      }));

    const payload: Record<string, unknown> = {
      model: requestedModel,
      messages: [
        {
          role: "system",
          content:
            "You are Orbito GPT, a helpful, concise, and friendly AI assistant.",
        },
        ...priorMessages,
        { role: "user", content: message },
      ],
      temperature: 1,
      max_completion_tokens: 2048,
      top_p: 1,
      stream: true,
      stop: null,
    };

    // reasoning_effort matches Groq's GPT-OSS snippet; only attach for gpt-oss models
    if (requestedModel.startsWith("openai/gpt-oss-")) {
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
                const content: string =
                  parsed?.choices?.[0]?.delta?.content ?? "";
                if (content) {
                  controller.enqueue(encoder.encode(content));
                }
              } catch {
                // Skip partial/non-JSON keepalive lines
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
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Model-Used": requestedModel,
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
