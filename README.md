# Orbito GPT (Groq OpenAI-Compatible Chat)

A separate Next.js glassmorphism AI chatbot powered by **Groq's OpenAI-compatible API** (`https://api.groq.com/openai/v1/chat/completions`), featuring the **Urbanist** font, pill-set glassmorphism UI, animated Orbito logo, and ChatGPT-style thinking & streaming animations.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env.local` in this folder and add your Groq API key (from https://console.groq.com/keys):
   ```env
   GROQ_API_KEY=gsk_your_key_here
   ```
   *(You can also point it at OpenAI or xAI Grok by setting `OPENAI_BASE_URL` and `OPENAI_API_KEY`.)*
3. Run the dev server (runs on port `3001` so it won't conflict with Orbito chat on `3000`):
   ```bash
   npm run dev
   ```
4. Open http://localhost:3001

## Deploy to Vercel

1. Push this folder to a GitHub repo (or upload without `node_modules`, `.next`, or `.env.local`).
2. Add **`GROQ_API_KEY`** under **Project Settings → Environment Variables**.
3. Deploy (or redeploy after adding the variable).

## Supported Models (switchable in UI)

- `openai/gpt-oss-120b` (default)
- `openai/gpt-oss-20b`
- `llama-3.3-70b-versatile`
- `llama-3.1-8b-instant`
