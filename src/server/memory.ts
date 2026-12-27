import { exec, rows } from "./db";
import { aiConfigured, completeText } from "./router";

export interface MemoryRow {
  id: number;
  isi: string;
  createdAt: string;
}

const MAX_FACTS_PER_USER = 200;
const MAX_FACTS_PER_TURN = 5;
const MAX_FACT_CHARS = 280;

export async function listMemories(userId: number, limit = 60): Promise<MemoryRow[]> {
  try {
    const list = await rows<{ id: number; isi: string; created_at: string }>(
      `SELECT id, isi, created_at FROM memories
       WHERE user_id = ? AND aktif = 1
       ORDER BY id DESC LIMIT ?`,
      [userId, limit],
    );
    return list.map((r) => ({ id: Number(r.id), isi: String(r.isi), createdAt: String(r.created_at) }));
  } catch {
    return [];
  }
}

export async function countMemories(userId: number): Promise<number> {
  try {
    const list = await rows<{ c: number }>(
      `SELECT COUNT(*) AS c FROM memories WHERE user_id = ? AND aktif = 1`,
      [userId],
    );
    return Number(list[0]?.c ?? 0);
  } catch {
    return 0;
  }
}

export async function addMemory(userId: number, isi: string, sourceMessageId?: number | null): Promise<boolean> {
  const text = isi.replace(/\s+/g, " ").trim().slice(0, MAX_FACT_CHARS);
  if (text.length < 3) return false;
  if ((await countMemories(userId)) >= MAX_FACTS_PER_USER) return false;
  const existing = await listMemories(userId, MAX_FACTS_PER_USER);
  const normalized = text.toLowerCase();
  if (existing.some((m) => m.isi.toLowerCase() === normalized)) return false;
  try {
    await exec(
      `INSERT INTO memories (user_id, isi, sumber_message_id, aktif, created_at) VALUES (?, ?, ?, 1, NOW())`,
      [userId, text, sourceMessageId ?? null],
    );
    return true;
  } catch {
    return false;
  }
}

export async function deleteMemory(userId: number, id: number): Promise<boolean> {
  try {
    const res = await exec(`DELETE FROM memories WHERE id = ? AND user_id = ?`, [id, userId]);
    return res.affectedRows > 0;
  } catch {
    return false;
  }
}

// Blok memori untuk ditempel ke system prompt.
export async function memoryBlock(userId: number): Promise<string> {
  const list = await listMemories(userId, 60);
  if (list.length === 0) return "";
  const lines = list.map((m) => `- ${m.isi}`);
  return [
    "Memori persisten tentang pengguna ini (pakai kalau relevan, jangan disebut sebagai catatan sistem):",
    ...lines,
  ].join("\n");
}

function parseFacts(raw: string): string[] {
  const text = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === "string");
      }
    } catch {
      // lanjut ke fallback baris
    }
  }
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*\d.\s]+/, "").trim())
    .filter(Boolean);
}

// Setelah balasan selesai: minta model mengekstrak fakta jangka panjang tentang user.
export async function extractAndStoreMemories(opts: {
  userId: number;
  model: string;
  userText: string;
  assistantText: string;
  sourceMessageId?: number | null;
}): Promise<number> {
  if (!aiConfigured()) return 0;
  const userText = opts.userText.trim().slice(0, 4000);
  const assistantText = opts.assistantText.trim().slice(0, 4000);
  if (!userText || !assistantText) return 0;

  let raw = "";
  try {
    raw = await completeText({
      model: opts.model,
      temperature: 0,
      signal: AbortSignal.timeout(15_000),
      messages: [
        {
          role: "system",
          content:
            "Kamu mengekstrak fakta jangka panjang tentang pengguna dari satu percakapan. " +
            "Balas HANYA JSON array berisi string fakta singkat berbahasa Indonesia, maksimal 5 item. " +
            "Simpan hanya fakta stabil tentang pengguna (nama, peran, preferensi, proyek, gaya kerja). " +
            "Jangan simpan hal sementara, pertanyaan, candaan, atau isi jawaban asisten. " +
            "Kalau tidak ada fakta baru, balas [].",
        },
        {
          role: "user",
          content: `Pesan pengguna:\n${userText}\n\nJawaban asisten:\n${assistantText}`,
        },
      ],
    });
  } catch {
    return 0;
  }

  const facts = parseFacts(raw)
    .map((f) => f.replace(/\s+/g, " ").trim())
    .filter((f) => f.length >= 3 && f.length <= MAX_FACT_CHARS);

  let stored = 0;
  for (const fact of facts.slice(0, MAX_FACTS_PER_TURN)) {
    if (await addMemory(opts.userId, fact, opts.sourceMessageId ?? null)) stored += 1;
  }
  return stored;
}
