import { NextResponse, after } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { extractTextFromFile } from "@/src/server/doc-extract";
import { checkRateLimit } from "@/src/server/rate-limit";
import { createDocument, deleteDocument, embedDocument, listDocuments } from "@/src/server/rag";
import { embedConfigured } from "@/src/server/embeddings";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  try {
    const documents = await listDocuments(user.id);
    return NextResponse.json({ documents, embedConfigured: embedConfigured() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat dokumen." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  if (!embedConfigured()) {
    return NextResponse.json(
      { error: "Embedding belum dikonfigurasi di server (EMBED_BASE_URL / EMBED_API_KEY)." },
      { status: 503 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Body harus multipart/form-data." }, { status: 400 });
  }

  const rl = checkRateLimit(`doc:${user.id}`, 20);
  if (!rl.ok) {
    return NextResponse.json(
      { error: `Terlalu banyak upload dokumen. Coba lagi dalam ${rl.retryAfter} detik.` },
      { status: 429 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "File dokumen tidak ditemukan." }, { status: 400 });
  }

  try {
    const extracted = await extractTextFromFile(file);
    const doc = await createDocument(user.id, {
      nama: file.name,
      mime: extracted.mime,
      ukuran: file.size,
      text: extracted.text,
    });
    after(() => embedDocument(doc.id).catch(() => ({ embedded: 0 })));
    return NextResponse.json({
      document: {
        id: doc.id,
        nama: file.name,
        mime: extracted.mime,
        ukuran: file.size,
        jumlahChunk: doc.jumlahChunk,
        terEmbed: 0,
        status: "processing",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses dokumen." },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  const id = Number(new URL(request.url).searchParams.get("id") ?? 0);
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }
  const ok = await deleteDocument(user.id, id);
  if (!ok) return NextResponse.json({ error: "Dokumen tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
