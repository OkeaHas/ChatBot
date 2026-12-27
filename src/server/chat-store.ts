import { exec, one, rows } from "./db";
import type { Attachment } from "@/lib/types";

export interface ConvDTO {
  id: string;
  title: string;
  modelId: string;
  systemPrompt: string;
  temperature: number;
  pinned: boolean;
  projectId: string | null;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

export interface MsgDTO {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  model?: string;
  createdAt: number;
  status: "ok" | "streaming" | "stopped" | "error";
  attachments?: Attachment[];
}

interface ConvRow {
  id: number;
  title: string;
  model_id: string | null;
  system_prompt: string | null;
  temperature: string | number;
  pinned: number;
  project_id?: number | null;
  created_at: string;
  updated_at: string;
  message_count?: number;
}

interface MsgRow {
  id: number;
  conversation_id: number;
  role: string;
  content: string;
  model: string | null;
  status: string;
  attachments: string | null;
  created_at: string;
  message_count?: number;
}

function toMs(value: string | null): number {
  if (!value) return Date.now();
  return new Date(`${value.replace(" ", "T")}Z`).getTime();
}

function parseAttachments(raw: string | null): Attachment[] | undefined {
  if (!raw) return undefined;
  try {
    const list = JSON.parse(raw) as Attachment[];
    return Array.isArray(list) && list.length > 0 ? list : undefined;
  } catch {
    return undefined;
  }
}

function convDTO(r: ConvRow): ConvDTO {
  return {
    id: String(r.id),
    title: r.title,
    modelId: r.model_id ?? "",
    systemPrompt: r.system_prompt ?? "",
    temperature: Number(r.temperature),
    pinned: Boolean(r.pinned),
    projectId: r.project_id ? String(r.project_id) : null,
    createdAt: toMs(r.created_at),
    updatedAt: toMs(r.updated_at),
    messageCount: r.message_count ?? 0,
  };
}

function msgDTO(r: MsgRow): MsgDTO {
  return {
    id: String(r.id),
    conversationId: String(r.conversation_id),
    role: r.role === "assistant" ? "assistant" : "user",
    content: r.content,
    model: r.model ?? undefined,
    createdAt: toMs(r.created_at),
    status: (r.status as MsgDTO["status"]) ?? "ok",
    attachments: parseAttachments(r.attachments),
  };
}

const CONV_SELECT = `SELECT c.id, c.title, c.model_id, c.system_prompt, c.temperature, c.pinned,
  c.project_id, c.created_at, c.updated_at,
  (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
  FROM conversations c`;

export async function listConversations(userId: number): Promise<ConvDTO[]> {
  const list = await rows<ConvRow>(
    `${CONV_SELECT} WHERE c.user_id = ? AND c.archived = 0 ORDER BY c.pinned DESC, c.updated_at DESC LIMIT 200`,
    [userId],
  );
  return list.map(convDTO);
}

export async function getConversation(userId: number, convId: number): Promise<ConvDTO | null> {
  const row = await one<ConvRow>(`${CONV_SELECT} WHERE c.user_id = ? AND c.id = ? LIMIT 1`, [
    userId,
    convId,
  ]);
  return row ? convDTO(row) : null;
}

export async function listMessages(convId: number): Promise<MsgDTO[]> {
  const list = await rows<MsgRow>(
    `SELECT id, conversation_id, role, content, model, status, attachments, created_at
       FROM messages WHERE conversation_id = ? ORDER BY id ASC`,
    [convId],
  );
  return list.map(msgDTO);
}

export async function createConversation(
  userId: number,
  data: { title: string; modelId: string; systemPrompt: string; temperature: number; projectId?: number | null },
): Promise<number> {
  const res = await exec(
    `INSERT INTO conversations (user_id, title, model_id, system_prompt, temperature, project_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      userId,
      data.title.slice(0, 200),
      data.modelId.slice(0, 128),
      data.systemPrompt,
      data.temperature,
      data.projectId ?? null,
    ],
  );
  return res.insertId;
}

export async function updateConversation(
  userId: number,
  convId: number,
  patch: {
    title?: string;
    pinned?: boolean;
    modelId?: string;
    systemPrompt?: string;
    temperature?: number;
    archived?: boolean;
    projectId?: number | null;
  },
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.title !== undefined) {
    sets.push("title = ?");
    params.push(patch.title.slice(0, 200));
  }
  if (patch.pinned !== undefined) {
    sets.push("pinned = ?");
    params.push(patch.pinned ? 1 : 0);
  }
  if (patch.modelId !== undefined) {
    sets.push("model_id = ?");
    params.push(patch.modelId.slice(0, 128));
  }
  if (patch.systemPrompt !== undefined) {
    sets.push("system_prompt = ?");
    params.push(patch.systemPrompt.slice(0, 20000));
  }
  if (patch.temperature !== undefined) {
    sets.push("temperature = ?");
    params.push(Math.max(0, Math.min(2, patch.temperature)));
  }
  if (patch.archived !== undefined) {
    sets.push("archived = ?");
    params.push(patch.archived ? 1 : 0);
  }
  if (patch.projectId !== undefined) {
    sets.push("project_id = ?");
    params.push(patch.projectId ?? null);
  }
  if (sets.length === 0) return false;
  sets.push("updated_at = NOW()");
  const res = await exec(
    `UPDATE conversations SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`,
    [...params, convId, userId],
  );
  return res.affectedRows > 0;
}

export async function touchConversation(convId: number): Promise<void> {
  await exec(`UPDATE conversations SET updated_at = NOW() WHERE id = ?`, [convId]);
}

export async function deleteConversation(userId: number, convId: number): Promise<boolean> {
  const res = await exec(`DELETE FROM conversations WHERE id = ? AND user_id = ?`, [convId, userId]);
  return res.affectedRows > 0;
}

export async function addMessage(
  convId: number,
  data: {
    role: "user" | "assistant";
    content: string;
    model?: string | null;
    status?: "ok" | "streaming" | "stopped" | "error";
    parentId?: number | null;
    attachments?: unknown[] | null;
  },
): Promise<number> {
  const res = await exec(
    `INSERT INTO messages (conversation_id, parent_id, role, content, model, status, attachments)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      convId,
      data.parentId ?? null,
      data.role,
      data.content,
      data.model ?? null,
      data.status ?? "ok",
      data.attachments && data.attachments.length > 0 ? JSON.stringify(data.attachments) : null,
    ],
  );
  return res.insertId;
}

export async function updateMessage(
  messageId: number,
  data: {
    content: string;
    status: "ok" | "streaming" | "stopped" | "error";
    promptTokens?: number;
    completionTokens?: number;
  },
): Promise<void> {
  await exec(
    `UPDATE messages SET content = ?, status = ?, prompt_tokens = ?, completion_tokens = ? WHERE id = ?`,
    [
      data.content,
      data.status,
      data.promptTokens ?? 0,
      data.completionTokens ?? 0,
      messageId,
    ],
  );
}

export async function deleteMessage(userId: number, messageId: number): Promise<void> {
  await exec(
    `DELETE m FROM messages m JOIN conversations c ON c.id = m.conversation_id
      WHERE m.id = ? AND c.user_id = ?`,
    [messageId, userId],
  );
}

export async function lastUserMessage(convId: number): Promise<MsgDTO | null> {
  const row = await one<MsgRow>(
    `SELECT id, conversation_id, role, content, model, status, attachments, created_at
       FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY id DESC LIMIT 1`,
    [convId],
  );
  return row ? msgDTO(row) : null;
}

export async function messagesAfter(convId: number, afterId: number): Promise<MsgDTO[]> {
  const list = await rows<MsgRow>(
    `SELECT id, conversation_id, role, content, model, status, attachments, created_at
       FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id ASC`,
    [convId, afterId],
  );
  return list.map(msgDTO);
}

export async function contextMessages(convId: number, limit = 40): Promise<MsgDTO[]> {
  const list = await rows<MsgRow>(
    `SELECT id, conversation_id, role, content, model, status, attachments, created_at
       FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?`,
    [convId, limit],
  );
  return list.reverse().map(msgDTO);
}

export async function addUsage(data: {
  userId: number;
  conversationId: number;
  messageId: number;
  model: string;
  promptTokens: number;
  completionTokens: number;
  ms: number;
  status: string;
}): Promise<void> {
  await exec(
    `INSERT INTO usage_logs (user_id, conversation_id, message_id, model, prompt_tokens, completion_tokens, ms, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.userId,
      data.conversationId,
      data.messageId,
      data.model,
      data.promptTokens,
      data.completionTokens,
      data.ms,
      data.status,
    ],
  );
}

export async function tokensUsedToday(userId: number): Promise<number> {
  const row = await one<{ total: string | number | null }>(
    `SELECT COALESCE(SUM((g.prompt_tokens + g.completion_tokens) * COALESCE(m.biaya_bobot, 1)), 0) AS total
       FROM usage_logs g LEFT JOIN models m ON m.id = g.model
      WHERE g.user_id = ? AND DATE(g.created_at) = CURDATE()`,
    [userId],
  );
  return Number(row?.total ?? 0);
}

export async function tokensUsedMonth(userId: number): Promise<number> {
  const row = await one<{ total: string | number | null }>(
    `SELECT COALESCE(SUM((g.prompt_tokens + g.completion_tokens) * COALESCE(m.biaya_bobot, 1)), 0) AS total
       FROM usage_logs g LEFT JOIN models m ON m.id = g.model
      WHERE g.user_id = ? AND g.created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`,
    [userId],
  );
  return Number(row?.total ?? 0);
}

export async function getQuota(userId: number): Promise<{
  harian: number;
  terpakai: number;
  bulanan: number;
  terpakaiBulanan: number;
}> {
  const user = await one<{ kuota_harian: number; kuota_bulanan: number }>(
    `SELECT kuota_harian, kuota_bulanan FROM users WHERE id = ? LIMIT 1`,
    [userId],
  );
  const [terpakai, terpakaiBulanan] = await Promise.all([
    tokensUsedToday(userId),
    tokensUsedMonth(userId),
  ]);
  return {
    harian: Number(user?.kuota_harian ?? 0),
    terpakai,
    bulanan: Number(user?.kuota_bulanan ?? 0),
    terpakaiBulanan,
  };
}

export async function listModels(): Promise<
  { id: string; label: string; owner: string; contextWindow: number; maxOutput: number; vision: boolean; tools: boolean; reasoning: boolean; note: string }[]
> {
  const list = await rows<{
    id: string;
    label: string;
    owner: string;
    context_window: number;
    max_output: number;
    vision: number;
    tools: number;
    reasoning: number;
    note: string;
  }>(`SELECT id, label, owner, context_window, max_output, vision, tools, reasoning, note
        FROM models WHERE aktif = 1 ORDER BY urutan ASC, label ASC`);
  return list.map((m) => ({
    id: m.id,
    label: m.label,
    owner: m.owner,
    contextWindow: Number(m.context_window),
    maxOutput: Number(m.max_output),
    vision: Boolean(m.vision),
    tools: Boolean(m.tools),
    reasoning: Boolean(m.reasoning),
    note: m.note,
  }));
}
