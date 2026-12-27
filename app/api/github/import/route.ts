import { NextResponse, after } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { embedConfigured } from "@/src/server/embeddings";
import { fetchPublicRepo, parseRepoUrl } from "@/src/server/github-import";
import { checkRateLimit } from "@/src/server/rate-limit";
import { createDocument, embedDocument } from "@/src/server/rag";

// Impor repo GitHub publik sebagai dokumen RAG: POST { url: "https://github.com/owner/repo" }.
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  if (!embedConfigured()) {
    return NextResponse.json(
      { error: "Embedding belum dikonfigurasi, dokumen tidak bisa diproses." },
      { status: 503 },
    );
  }

  const rl = checkRateLimit(`gh:${user.id}`, 10);
  if (!rl.ok) {
    return NextResponse.json(
      { error: `Terlalu banyak impor GitHub. Coba lagi dalam ${rl.retryAfter} detik.` },
      { status: 429 },
    );
  }

  let body: { url?: string };
  try {
    body = (await request.json()) as { url?: string };
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const source = parseRepoUrl(body.url ?? "");
  if (!source) {
    return NextResponse.json(
      { error: "URL repo tidak valid. Contoh: https://github.com/owner/repo" },
      { status: 400 },
    );
  }

  try {
    const repo = await fetchPublicRepo(source);
    const doc = await createDocument(user.id, {
      nama: `GitHub ${repo.nama}`,
      mime: "text/x-github-repo",
      ukuran: Buffer.byteLength(repo.text, "utf8"),
      text: repo.text,
    });
    after(() => embedDocument(doc.id).catch(() => ({ embedded: 0 })));
    return NextResponse.json({
      document: {
        id: doc.id,
        nama: `GitHub ${repo.nama}`,
        jumlahChunk: doc.jumlahChunk,
        branch: repo.branch,
        files: repo.files.length,
        status: "processing",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal membaca repo GitHub." },
      { status: 400 },
    );
  }
}
