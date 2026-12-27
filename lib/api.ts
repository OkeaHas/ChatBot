import type { Attachment, ChatMessage, Conversation, ModelInfo } from "./types";

export interface ApiUser {
  id: string;
  email: string;
  nama: string;
  role: "admin" | "member";
}

export interface MeResponse {
  user: ApiUser;
  quota: { harian: number; terpakai: number; bulanan: number; terpakaiBulanan: number };
  aiConfigured: boolean;
  notice?: string;
  maintenance?: boolean;
}

export interface ModelsResponse {
  models: ModelInfo[];
  aiConfigured: boolean;
}

export interface ApiConvDTO {
  id: string;
  title: string;
  modelId: string;
  systemPrompt: string;
  temperature: number;
  pinned: boolean;
  projectId?: string | null;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

export interface ApiMsgDTO {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  model?: string;
  createdAt: number;
  status: "ok" | "streaming" | "stopped" | "error";
  attachments?: Attachment[];
}

export function toConversation(dto: ApiConvDTO): Conversation {
  return {
    id: dto.id,
    title: dto.title,
    modelId: dto.modelId,
    systemPrompt: dto.systemPrompt ?? "",
    temperature: dto.temperature ?? 0.7,
    pinned: Boolean(dto.pinned),
    projectId: dto.projectId ?? null,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    messages: [],
    messageCount: dto.messageCount ?? 0,
  };
}

export function toMessage(dto: ApiMsgDTO): ChatMessage {
  return {
    id: dto.id,
    role: dto.role,
    content: dto.content,
    model: dto.model,
    createdAt: dto.createdAt,
    status: dto.status === "ok" ? "done" : dto.status,
    attachments: dto.attachments,
  };
}

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (res.status === 401) {
    if (typeof window !== "undefined") window.location.replace("/login");
    throw new Error("Belum login.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Permintaan gagal (HTTP ${res.status}).`);
  return data;
}
