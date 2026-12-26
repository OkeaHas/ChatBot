import { exec, one, rows } from "./db";
import { embedConfigured, embedTexts } from "./embeddings";

export interface DocRow {
  id: number;
  nama: string;
  mime: string;
  ukuran: number;
  jumlahChunk: number;
  terEmbed: number;
  status: string;
  error: string | null;
  createdAt: string;
}

export interface RagChunk {
  id: number;
  documentId: number;
  nama: string;
  urutan: number;
  text: string;
  dist: number;
}

const CHUNK_CHARS = 2800;
const OVERLAP_CHARS = 400;
const MAX_CHUNKS_PER_DOC = 400;
const MAX_BATCH_TEXTS = 24;
const MAX_BATCH_CHARS = 28_000;
const BATCH_GAP_MS = 800;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Pecah teks jadi chunk ~700 token (≈2800 karakter) dengan overlap, utamakan batas paragraf.
export function chunkText(input: string): string[] {
  const text = input.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim();
  if (!text) return [];

  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  const push = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
    current = "";
  };

  const addLong = (para: string) => {
    let start = 0;
    while (start < para.length) {
      const end = Math.min(para.length, start + CHUNK_CHARS);
      const piece = para.slice(start, end).trim();
      if (piece) chunks.push(piece);
      if (end >= para.length) break;
      start = Math.max(end - OVERLAP_CHARS, start + 1);
    }
  };

  for (const para of paragraphs) {
    if (para.length > CHUNK_CHARS) {
      push();
      addLong(para);
      continue;
    }
    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length > CHUNK_CHARS) {
      push();
      const tail = current.slice(-OVERLAP_CHARS);
      current = `${tail}\n\n${para}`.trim();
    } else {
      current = candidate;
    }
  }
  push();

  return chunks.slice(0, MAX_CHUNKS_PER_DOC);
}

function vectorParam(vec: number[]): string {
  return `[${vec.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0)).join(",")}]`;
}

export async function createDocument(
  userId: number,
  data: { nama: string; mime: string; ukuran: number; text: string },
): Promise<{ id: number; jumlahChunk: number }> {
  const chunks = chunkText(data.text);
  if (chunks.length === 0) throw new Error("Dokumen tidak berisi teks yang bisa dibaca.");

  const inserted = await exec(
    `INSERT INTO documents (user_id, nama, mime, ukuran, jumlah_chunk, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'processing', NOW())`,
    [userId, data.nama.slice(0, 250), data.mime.slice(0, 100), data.ukuran, chunks.length],
  );
  const docId = Number(inserted.insertId);

  for (let i = 0; i < chunks.length; i += 1) {
    await exec(
      `INSERT INTO document_chunks (document_id, user_id, urutan, text, created_at)
       VALUES (?, ?, ?, ?, NOW())`,
      [docId, userId, i, chunks[i]],
    );
  }
  return { id: docId, jumlahChunk: chunks.length };
}

export async function listDocuments(userId: number): Promise<DocRow[]> {
  const list = await rows<{
    id: number;
    nama: string;
    mime: string;
    ukuran: number;
    jumlah_chunk: number;
    status: string;
    error: string | null;
    created_at: string;
    terembed: number;
  }>(
    `SELECT d.id, d.nama, d.mime, d.ukuran, d.jumlah_chunk, d.status, d.error, d.created_at,
            (SELECT COUNT(*) FROM document_chunks c WHERE c.document_id = d.id AND c.embedding IS NOT NULL) AS terembed
     FROM documents d
     WHERE d.user_id = ?
     ORDER BY d.id DESC
     LIMIT 200`,
    [userId],
  );
  return list.map((r) => ({
    id: Number(r.id),
    nama: String(r.nama),
    mime: String(r.mime),
    ukuran: Number(r.ukuran),
    jumlahChunk: Number(r.jumlah_chunk),
    terEmbed: Number(r.terembed ?? 0),
    status: String(r.status),
    error: r.error,
    createdAt: String(r.created_at),
  }));
}

export async function getDocument(userId: number, id: number): Promise<DocRow | null> {
  const list = await listDocuments(userId);
  return list.find((d) => d.id === id) ?? null;
}

export async function deleteDocument(userId: number, id: number): Promise<boolean> {
  const doc = await one<{ id: number }>(`SELECT id FROM documents WHERE id = ? AND user_id = ? LIMIT 1`, [
    id,
    userId,
  ]);
  if (!doc) return false;
  await exec(`DELETE FROM documents WHERE id = ? AND user_id = ?`, [id, userId]);
  return true;
}

// Worker: embed semua chunk dokumen yang belum punya vektor. Jalan di background.
export async function embedDocument(docId: number): Promise<{ embedded: number; error?: string }> {
  if (!embedConfigured()) return { embedded: 0, error: "Embedding belum dikonfigurasi." };

  const doc = await one<{ id: number; user_id: number }>(
    `SELECT id, user_id FROM documents WHERE id = ? LIMIT 1`,
    [docId],
  );
  if (!doc) return { embedded: 0, error: "Dokumen tidak ditemukan." };

  const pending = await rows<{ id: number; text: string }>(
    `SELECT id, text FROM document_chunks
     WHERE document_id = ? AND embedding IS NULL
     ORDER BY urutan ASC`,
    [docId],
  );
  if (pending.length === 0) {
    await exec(`UPDATE documents SET status = 'ok', error = NULL WHERE id = ?`, [docId]);
    return { embedded: 0 };
  }

  let embedded = 0;
  let firstBatch = true;
  let idx = 0;

  while (idx < pending.length) {
    const batch: { id: number; text: string }[] = [];
    let chars = 0;
    while (idx < pending.length && batch.length < MAX_BATCH_TEXTS) {
      const next = pending[idx];
      if (batch.length > 0 && chars + next.text.length > MAX_BATCH_CHARS) break;
      batch.push(next);
      chars += next.text.length;
      idx += 1;
    }

    if (!firstBatch) await sleep(BATCH_GAP_MS);
    firstBatch = false;

    try {
      const vectors = await embedTexts(
        batch.map((b) => b.text),
        { inputType: "document" },
      );
      for (let i = 0; i < batch.length; i += 1) {
        await exec(`UPDATE document_chunks SET embedding = VEC_FromText(?) WHERE id = ?`, [
          vectorParam(vectors[i]),
          batch[i].id,
        ]);
        embedded += 1;
      }
      await exec(`UPDATE documents SET status = 'processing', error = NULL WHERE id = ?`, [docId]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Embedding gagal.";
      await exec(`UPDATE documents SET status = 'error', error = ? WHERE id = ?`, [
        message.slice(0, 250),
        docId,
      ]);
      return { embedded, error: message };
    }
  }

  const left = await one<{ c: number }>(
    `SELECT COUNT(*) AS c FROM document_chunks WHERE document_id = ? AND embedding IS NULL`,
    [docId],
  );
  const remaining = Number(left?.c ?? 0);
  await exec(
    `UPDATE documents SET status = ?, error = ? WHERE id = ?`,
    [remaining === 0 ? "ok" : "partial", remaining === 0 ? null : `${remaining} chunk belum ter-embed`, docId],
  );
  return { embedded };
}

// Query: embed pertanyaan lalu ambil chunk terdekat (cosine distance terkecil).
export async function searchChunks(
  userId: number,
  queryText: string,
  limit = 6,
): Promise<{ chunks: RagChunk[]; error?: string }> {
  if (!embedConfigured()) return { chunks: [], error: "Embedding belum dikonfigurasi." };
  const q = queryText.trim().slice(0, 2000);
  if (!q) return { chunks: [] };

  let queryVec: number[];
  try {
    const [vec] = await embedTexts([q], { inputType: "query" });
    queryVec = vec;
  } catch (err) {
    return { chunks: [], error: err instanceof Error ? err.message : "Gagal embed pertanyaan." };
  }

  try {
    const list = await rows<{
      id: number;
      document_id: number;
      nama: string;
      urutan: number;
      text: string;
      dist: number;
    }>(
      `SELECT c.id, c.document_id, d.nama, c.urutan, c.text,
              VEC_DISTANCE_COSINE(c.embedding, VEC_FromText(?)) AS dist
       FROM document_chunks c
       JOIN documents d ON d.id = c.document_id
       WHERE c.user_id = ? AND c.embedding IS NOT NULL
       ORDER BY dist ASC
       LIMIT ?`,
      [vectorParam(queryVec), userId, limit],
    );
    const chunks = list
      .map((r) => ({
        id: Number(r.id),
        documentId: Number(r.document_id),
        nama: String(r.nama),
        urutan: Number(r.urutan),
        text: String(r.text),
        dist: Number(r.dist),
      }))
      .filter((c) => Number.isFinite(c.dist) && c.dist <= 0.85);
    return { chunks };
  } catch (err) {
    return { chunks: [], error: err instanceof Error ? err.message : "Pencarian dokumen gagal." };
  }
}

export function formatRagContext(chunks: RagChunk[]): string {
  const lines = chunks.map((c, i) => {
    const snippet = c.text.replace(/\s+/g, " ").slice(0, 1800);
    return `[${i + 1}] Dokumen: ${c.nama} (chunk ${c.urutan + 1})\n${snippet}`;
  });
  return [
    "Kutipan dokumen milik pengguna yang paling relevan dengan pertanyaan terakhir:",
    ...lines,
    "",
    "Jawab dengan bersandar pada kutipan di atas kalau informasinya ada. Sebut sumbernya dengan nomor sitasi seperti [1] dan nama dokumennya. Kalau kutipan tidak cukup, katakan terus terang.",
  ].join("\n\n");
}
