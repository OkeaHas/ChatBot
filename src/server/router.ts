import http2 from "node:http2";
import { Readable } from "node:stream";
import { streamMockReply } from "@/lib/mock-chat";

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string;
}

// Cloudflare di depan gateway menolak TLS fingerprint Node h1.1 (403) —
// jadi request https ke gateway selalu lewat HTTP/2, plus UA browser.
const GATEWAY_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const MODELS_TTL_MS = 60_000;

export function aiConfigured(): boolean {
  return Boolean(process.env.AI_BASE_URL && process.env.AI_API_KEY);
}

function gatewayBase(): string {
  return (process.env.AI_BASE_URL ?? "").replace(/\/+$/, "");
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

interface GatewayResponse {
  status: number;
  ok: boolean;
  stream: Readable | null;
  close: () => void;
}

async function readAll(stream: Readable | null): Promise<string> {
  if (!stream) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks).toString("utf8");
}

interface GatewayInit {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

function gatewayRequest(url: string, init: GatewayInit = {}): Promise<GatewayResponse> {
  const u = new URL(url);
  const headers: Record<string, string> = {
    "user-agent": GATEWAY_UA,
    accept: "application/json, text/event-stream",
    ...(init.headers ?? {}),
  };

  if (u.protocol !== "https:") {
    return fetch(u, {
      method: init.method ?? "GET",
      headers,
      body: init.body,
      signal: init.signal,
    }).then((res) => ({
      status: res.status,
      ok: res.ok,
      stream: res.body ? (Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]) as Readable) : null,
      close: () => {},
    }));
  }

  return new Promise<GatewayResponse>((resolve, reject) => {
    const client = http2.connect(u.origin);
    const reqHeaders: Record<string, string> = {
      ...headers,
      ":method": init.method ?? "GET",
      ":path": `${u.pathname}${u.search}`,
    };
    if (init.body !== undefined) reqHeaders["content-length"] = String(Buffer.byteLength(init.body));

    const req = client.request(reqHeaders);
    const close = () => {
      try {
        req.close();
      } catch {
        // stream sudah tutup
      }
      client.close();
    };

    const onAbort = () => {
      req.close();
      client.close();
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (init.signal) {
      if (init.signal.aborted) {
        onAbort();
        return;
      }
      init.signal.addEventListener("abort", onAbort, { once: true });
    }

    client.on("error", (err) => reject(err));
    req.on("error", (err) => reject(err));
    req.on("response", (h) => {
      const status = Number(h[":status"] ?? 0);
      resolve({ status, ok: status >= 200 && status < 300, stream: req, close });
    });

    req.end(init.body ?? undefined);
  });
}

interface ModelListing {
  ids: string[];
  at: number;
}

let modelCache: ModelListing | null = null;

// Daftar model langsung dari gateway (OpenAI-compatible GET /models).
export async function listGatewayModels(force = false): Promise<string[]> {
  if (!aiConfigured()) return [];
  if (!force && modelCache && Date.now() - modelCache.at < MODELS_TTL_MS) return modelCache.ids;

  try {
    const res = await gatewayRequest(`${gatewayBase()}/models`, {
      method: "GET",
      headers: { Authorization: `Bearer ${process.env.AI_API_KEY ?? ""}` },
      signal: AbortSignal.timeout(8_000),
    });
    const text = await readAll(res.stream);
    res.close();
    if (!res.ok) return modelCache?.ids ?? [];
    const parsed = JSON.parse(text) as { data?: { id?: string }[] };
    const ids = (parsed.data ?? []).map((m) => m.id).filter((id): id is string => Boolean(id));
    modelCache = { ids, at: Date.now() };
    return ids;
  } catch {
    return modelCache?.ids ?? [];
  }
}

// Pastikan model yang diminta memang dilayani gateway; kalau tidak, pakai yang tersedia.
export async function resolveModelId(requested: string): Promise<string> {
  const fallback = (process.env.AI_DEFAULT_MODEL ?? "").trim();
  const ids = await listGatewayModels();
  if (ids.length === 0) return requested || fallback;
  if (requested && ids.includes(requested)) return requested;
  if (fallback && ids.includes(fallback)) return fallback;
  return ids[0];
}

// Panggilan POST JSON generik ke gateway (mis. /search untuk web search).
export async function gatewayPostJson(
  path: string,
  body: unknown,
  timeoutMs = 9_000,
): Promise<{ status: number; json: unknown; text: string }> {
  if (!aiConfigured()) throw new Error("Gateway AI belum dikonfigurasi.");
  const clean = path.startsWith("/") ? path : `/${path}`;
  const res = await gatewayRequest(`${gatewayBase()}${clean}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.AI_API_KEY ?? ""}`,
      accept: "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await readAll(res.stream).catch(() => "");
  res.close();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

// Panggilan non-stream (dipakai untuk ekstraksi memori).
export async function completeText(opts: {
  model: string;
  messages: ChatTurn[];
  temperature?: number;
  signal?: AbortSignal;
}): Promise<string> {
  if (!aiConfigured()) return "";
  const res = await gatewayRequest(`${gatewayBase()}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.AI_API_KEY ?? ""}`,
    },
    body: JSON.stringify({
      model: opts.model,
      messages: opts.messages,
      temperature: opts.temperature ?? 0,
      stream: false,
    }),
    signal: opts.signal,
  });
  const text = await readAll(res.stream);
  res.close();
  if (!res.ok) throw new Error(`AI gateway ${res.status}`);
  const parsed = JSON.parse(text) as {
    choices?: { message?: { content?: string | null } }[];
  };
  return parsed.choices?.[0]?.message?.content ?? "";
}

interface StreamCompletionOptions {
  model: string;
  messages: ChatTurn[];
  temperature: number;
  signal?: AbortSignal;
  mockPrompt?: string;
  mockHasImages?: boolean;
}

// Stream delta teks dari gateway OpenAI-compatible atau mock kalau belum dikonfigurasi.
export async function* streamCompletion(
  opts: StreamCompletionOptions,
): AsyncGenerator<string, void, unknown> {
  if (!aiConfigured()) {
    const prompt =
      opts.mockPrompt ??
      [...opts.messages].reverse().find((m) => m.role === "user")?.content ??
      "";
    yield* streamMockReply(prompt, opts.signal, opts.mockHasImages ?? false);
    return;
  }

  const res = await gatewayRequest(`${gatewayBase()}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.AI_API_KEY ?? ""}`,
    },
    body: JSON.stringify({
      model: opts.model,
      messages: opts.messages,
      temperature: opts.temperature,
      stream: true,
    }),
    signal: opts.signal,
  });

  if (!res.ok) {
    const detail = await readAll(res.stream).catch(() => "");
    res.close();
    let message = detail.slice(0, 300);
    try {
      const parsed = JSON.parse(detail) as { error?: { message?: string } | string };
      const raw = typeof parsed.error === "string" ? parsed.error : parsed.error?.message;
      if (raw) message = raw;
    } catch {
      // bukan JSON: pakai potongan mentah
    }
    throw new Error(`AI gateway ${res.status}: ${message}`);
  }

  const decoder = new TextDecoder();
  let buffer = "";

  try {
    if (!res.stream) return;
    for await (const chunk of res.stream) {
      buffer += decoder.decode(chunk as Buffer, { stream: true });

      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const json = JSON.parse(payload) as {
            choices?: { delta?: { content?: string | null } }[];
          };
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          // potongan bukan JSON valid: abaikan
        }
      }
    }
  } finally {
    res.close();
  }
}
