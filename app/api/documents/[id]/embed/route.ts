import { NextResponse, after } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { exec } from "@/src/server/db";
import { embedConfigured } from "@/src/server/embeddings";
import { embedDocument, getDocument } from "@/src/server/rag";

interface Ctx {
  params: Promise<{ id: string }>;
}

// Lanjutkan embedding chunk yang tertunda (mis. setelah restart / kena rate limit).
export async function POST(_request: Request, { params }: Ctx) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  if (!embedConfigured()) {
    return NextResponse.json({ error: "Embedding belum dikonfigurasi." }, { status: 503 });
  }

  const { id } = await params;
  const docId = Number(id);
  if (!Number.isFinite(docId) || docId <= 0) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }
  const doc = await getDocument(user.id, docId);
  if (!doc) return NextResponse.json({ error: "Dokumen tidak ditemukan." }, { status: 404 });

  await exec(`UPDATE documents SET status = 'processing', error = NULL WHERE id = ? AND user_id = ?`, [
    docId,
    user.id,
  ]);
  after(() => embedDocument(docId).catch(() => ({ embedded: 0 })));
  return NextResponse.json({ ok: true, status: "processing" });
}
