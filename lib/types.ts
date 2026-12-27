export type Role = "user" | "assistant";

export type MessageStatus = "streaming" | "done" | "stopped" | "error";

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  source: "upload" | "github";
  url?: string;
  width?: number;
  height?: number;
  text?: string;
  kind?: "image" | "file";
}

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  model?: string;
  createdAt: number;
  status: MessageStatus;
  attachments?: Attachment[];
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  modelId: string;
  systemPrompt: string;
  temperature: number;
  pinned: boolean;
  projectId?: string | null;
  createdAt: number;
  updatedAt: number;
  messageCount?: number;
}

export interface ModelInfo {
  id: string;
  label: string;
  owner: string;
  contextWindow: number;
  maxOutput: number;
  vision: boolean;
  tools: boolean;
  reasoning: boolean;
  note: string;
}

export type Theme = "light" | "dark" | "glass";
