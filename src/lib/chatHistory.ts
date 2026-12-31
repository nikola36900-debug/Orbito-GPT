export type ThemeAccent = "amber" | "cyan" | "violet" | "emerald";

export type SavedMessage = {
  id: string;
  role: "user" | "ai";
  text: string;
  model?: string;
  reasoning?: string;
  thoughtMs?: number;
  imageNames?: string[];
  files?: { name: string; size: number }[];
  isError?: boolean;
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  model?: string;
  messages: SavedMessage[];
};

export const HISTORY_STORAGE_KEY = "orbito_gpt_conversations_v1";
export const THEME_STORAGE_KEY = "orbito_gpt_theme_v1";
const MAX_CONVERSATIONS = 50;

export function makeConversationTitle(messages: SavedMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user");
  if (!firstUser) return "New chat";
  const cleaned = firstUser.text.replace(/\s+/g, " ").trim();
  if (cleaned) {
    return cleaned.length > 48 ? `${cleaned.slice(0, 48)}…` : cleaned;
  }
  if (firstUser.imageNames?.length) {
    return `Photo: ${firstUser.imageNames[0]}`.slice(0, 48);
  }
  if (firstUser.files?.length) {
    return `File: ${firstUser.files[0].name}`.slice(0, 48);
  }
  return "New chat";
}

export function loadConversations(): Conversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (c): c is Conversation =>
          Boolean(c) &&
          typeof c.id === "string" &&
          typeof c.title === "string" &&
          Array.isArray(c.messages)
      )
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_CONVERSATIONS);
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  if (typeof window === "undefined") return;
  const trimmed = [...conversations]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, MAX_CONVERSATIONS);
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    try {
      window.localStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify(
          trimmed.slice(0, Math.max(5, Math.floor(trimmed.length / 2)))
        )
      );
    } catch {
      // Storage unavailable
    }
  }
}

export function upsertConversation(
  list: Conversation[],
  convo: Conversation
): Conversation[] {
  const without = list.filter((c) => c.id !== convo.id);
  return [convo, ...without]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_CONVERSATIONS);
}

export function loadTheme(): ThemeAccent {
  if (typeof window === "undefined") return "amber";
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === "amber" || val === "cyan" || val === "violet" || val === "emerald") {
      return val;
    }
  } catch {
    // ignore
  }
  return "amber";
}

export function saveTheme(theme: ThemeAccent): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

export function formatConversationMarkdown(
  title: string,
  messages: SavedMessage[]
): string {
  const lines = [`# ${title}`, "", `_Exported from Orbito GPT_`, ""];
  for (const m of messages) {
    lines.push(m.role === "user" ? "## You" : `## Orbito GPT${m.model ? ` (${m.model})` : ""}`);
    if (m.imageNames?.length) {
      lines.push(`*Attached photos:* ${m.imageNames.join(", ")}`);
    }
    if (m.files?.length) {
      lines.push(`*Attached files:* ${m.files.map((f) => f.name).join(", ")}`);
    }
    if (m.text) lines.push(m.text);
    lines.push("");
  }
  return lines.join("\n");
}

export function formatConversationTxt(
  title: string,
  messages: SavedMessage[]
): string {
  const lines = [title, "=".repeat(Math.min(48, Math.max(10, title.length))), ""];
  for (const m of messages) {
    lines.push(m.role === "user" ? "YOU:" : "ORBITO GPT:");
    if (m.text) lines.push(m.text);
    lines.push("");
  }
  return lines.join("\n");
}

export function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
