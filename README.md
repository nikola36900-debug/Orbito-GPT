# Orbito GPT (Multimodal Voice · Vision · Files)

A Next.js glassmorphism AI assistant powered by **Groq's OpenAI-compatible API**, featuring:

- **Voice-to-Text (`whisper-large-v3-turbo`):** Live microphone recording with reactive audio waveform, language pills (`Auto`, `EN`, `HI` — supports English, Hindi, Hinglish & 90+ languages), plus audio file upload (`.mp3`, `.wav`, `.m4a`, `.ogg`, `.webm`, `.flac`).
- **Photo Analyzer & Live Camera (`qwen/qwen3.8-27b`):** Upload photos (up to 3, auto-compressed) or capture directly from your phone/laptop camera for visual Q&A, OCR, charts, and diagram analysis.
- **File Analysis:** Upload or drag-and-drop text, Markdown, CSV, JSON, logs, or source code files to summarize, debug, or ask questions.
- **Ultra-fast Streaming Chat (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`):** Real token-by-token SSE streaming, rotating cyan thinking indicator, and sleek **Urbanist** pill-set glassmorphism UI.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env.local` in this folder:
   ```env
   GROQ_API_KEY=gsk_your_key_here
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Open http://localhost:3001

## Deploy to Vercel

1. Push to GitHub and import into Vercel.
2. Add **`GROQ_API_KEY`** under **Settings → Environment Variables**.
3. Deploy (or redeploy after adding the variable).
