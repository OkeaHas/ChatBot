import type { ModelInfo } from "./types";

// Daftar awal diambil dari gateway DSC (GET /api/ai/v1/models).
// Nanti diganti hasil sync tabel `models` dari backend.
export const MODELS: ModelInfo[] = [
  {
    id: "deepseek-v4.1-flash:free",
    label: "DeepSeek V4.1 Flash",
    owner: "gateway DSC",
    contextWindow: 128_000,
    maxOutput: 32_768,
    vision: false,
    tools: false,
    reasoning: true,
    note: "Model gateway DSC, mendukung reasoning",
  },
];

export const DEFAULT_MODEL_ID = "deepseek-v4.1-flash:free";

export function formatContext(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M token`;
  return `${Math.round(n / 1000)}k token`;
}
