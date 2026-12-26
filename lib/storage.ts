import type { ChatMessage, Conversation, Theme } from "./types";

const CONV_KEY = "dschat:conversations";
const PREF_KEY = "dschat:prefs";

export interface Prefs {
  theme?: Theme;
  lastModelId?: string;
  sidebarCollapsed?: boolean;
  webSearch?: boolean;
  memory?: boolean;
  rag?: boolean;
}

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage penuh atau diblokir: abaikan, state tetap jalan di memori
  }
}

export function loadConversations(): Conversation[] {
  const list = read<Conversation[]>(CONV_KEY, []);
  if (!Array.isArray(list)) return [];
  return list.map((c) => ({
    ...c,
    messages: (c.messages ?? []).map((m: ChatMessage) => ({
      ...m,
      status: m.status === "streaming" ? "stopped" : m.status,
    })),
  }));
}

export function saveConversations(list: Conversation[]) {
  write(CONV_KEY, list);
}

export function loadPrefs(): Prefs {
  return read<Prefs>(PREF_KEY, {});
}

export function savePrefs(p: Prefs) {
  write(PREF_KEY, p);
}
