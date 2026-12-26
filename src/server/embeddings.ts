// Client embedding untuk RAG. Dua provider didukung:
//  - "gemini": Google Generative Language API (batchEmbedContents, gemini-embedding-2 / 001)
//  - "voyage": Voyage AI / MongoDB AI (OpenAI-compatible /embeddings, voyage-4)
// Env: EMBED_PROVIDER (gemini|voyage), EMBED_API_KEY, EMBED_MODEL, EMBED_BASE_URL (voyage saja).

export const EMBED_DIM = 1024;

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_MODELS: Record<EmbedProvider, string> = {
  gemini: "gemini-embedding-2",
  voyage: "voyage-4",
};

type EmbedProvider = "gemini" | "voyage";

export function embedConfigured(): boolean {
  const p = provider();
  if (!process.env.EMBED_API_KEY) return false;
  if (p === "voyage") return Boolean(process.env.EMBED_BASE_URL);
  return true;
}

function provider(): EmbedProvider {
  const raw = (process.env.EMBED_PROVIDER ?? "").trim().toLowerCase();
  if (raw === "gemini" || raw === "voyage") return raw;
  const base = process.env.EMBED_BASE_URL ?? "";
  if (base.includes("googleapis.com")) return "gemini";
  return "voyage";
}

function baseUrl(): string {
  return (process.env.EMBED_BASE_URL ?? "").replace(/\/+$/, "");
}

function modelName(): string {
  const p = provider();
  const fallback = DEFAULT_MODELS[p];
  const raw = (process.env.EMBED_MODEL ?? fallback).trim() || fallback;
  return raw.replace(/^models\//, "");
}

export interface EmbedOptions {
  inputType?: "document" | "query";
  signal?: AbortSignal;
}

const MAX_ATTEMPTS = 4;
const MAX_BATCH_GEMINI = 100;

function rateLimitWaitMs(p: EmbedProvider): number {
  return p === "gemini" ? 6_000 : 22_000;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorDetail(json: unknown, status: number): string {
  if (json && typeof json === "object") {
    const j = json as { detail?: unknown; error?: unknown };
    if (typeof j.detail === "string" && j.detail) return j.detail;
    if (typeof j.error === "string") return j.error;
    if (j.error && typeof j.error === "object") {
      const msg = (j.error as { message?: unknown }).message;
      if (typeof msg === "string" && msg) return msg;
    }
  }
  return `embed endpoint ${status}`;
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal,
): Promise<{ status: number; ok: boolean; json: unknown }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, ok: res.ok, json };
}

async function embedGemini(input: string[], opts: EmbedOptions): Promise<number[][]> {
  const model = modelName();
  const taskType = opts.inputType === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT";
  const key = process.env.EMBED_API_KEY ?? "";
  const out: number[][] = [];

  for (let start = 0; start < input.length; start += MAX_BATCH_GEMINI) {
    const batch = input.slice(start, start + MAX_BATCH_GEMINI);
    const body = {
      requests: batch.map((text) => ({
        model: `models/${model}`,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: EMBED_DIM,
      })),
    };
    const res = await postJson(
      `${GEMINI_BASE}/models/${model}:batchEmbedContents`,
      { "x-goog-api-key": key },
      body,
      opts.signal,
    );
    if (!res.ok) {
      const err = new Error(errorDetail(res.json, res.status)) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    const embeddings = (res.json as { embeddings?: { values?: number[] }[] } | null)?.embeddings ?? [];
    if (embeddings.length !== batch.length) {
      throw new Error("Respons embedding Gemini tidak sesuai jumlah input.");
    }
    for (const e of embeddings) out.push((e.values ?? []).slice(0, EMBED_DIM));
  }
  return out;
}

async function embedVoyage(input: string[], opts: EmbedOptions): Promise<number[][]> {
  const res = await postJson(
    `${baseUrl()}/embeddings`,
    { Authorization: `Bearer ${process.env.EMBED_API_KEY ?? ""}` },
    {
      model: modelName(),
      input,
      input_type: opts.inputType ?? "document",
      output_dimension: EMBED_DIM,
    },
    opts.signal,
  );
  if (!res.ok) {
    const err = new Error(errorDetail(res.json, res.status)) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const data = (res.json as { data?: { embedding?: number[] }[] } | null)?.data ?? [];
  if (data.length !== input.length) {
    throw new Error("Respons embedding Voyage tidak sesuai jumlah input.");
  }
  return data.map((d) => (d.embedding ?? []).slice(0, EMBED_DIM));
}

// Kirim sekumpulan teks ke endpoint embedding, balik vektor sejajar urutan input.
// Retry otomatis kalau kena rate limit (429) atau gangguan sementara (5xx).
export async function embedTexts(texts: string[], opts: EmbedOptions = {}): Promise<number[][]> {
  if (!embedConfigured()) throw new Error("Embedding belum dikonfigurasi (EMBED_API_KEY / EMBED_BASE_URL).");
  const input = texts.map((t) => t.slice(0, 32_000)).filter((t) => t.trim().length > 0);
  if (input.length === 0) return [];

  const p = provider();
  let lastError = "embed gagal";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const vectors = p === "gemini" ? await embedGemini(input, opts) : await embedVoyage(input, opts);
      if (vectors.length !== input.length || vectors.some((v) => !Array.isArray(v) || v.length === 0)) {
        throw new Error("Respons embedding kosong.");
      }
      return vectors;
    } catch (err) {
      const status = (err as { status?: number } | null)?.status ?? 0;
      lastError = err instanceof Error ? err.message : "embed gagal";
      const retryable = status === 0 || status === 429 || status >= 500;
      if (retryable && attempt < MAX_ATTEMPTS) {
        await sleep(status === 429 ? rateLimitWaitMs(p) : 2_000 * attempt);
        continue;
      }
      throw new Error(lastError);
    }
  }
  throw new Error(lastError);
}
