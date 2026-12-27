import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { extractTextFromFile } from "@/src/server/doc-extract";
import { checkRateLimit } from "@/src/server/rate-limit";

const MAX_TEXT_CHARS = 20_000;

// Ekstrak teks dari file yang dilampirkan di chat (semua format yang didukung doc-extract).
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });

  const rl = checkRateLimit(`attach:${user.id}`, 40);
  if (!rl.ok) {
    return NextResponse.json(
      { error: `Terlalu banyak unggahan. Coba lagi dalam ${rl.retryAfter} detik.` },
      { status: 429 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Body harus multipart/form-data." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "File tidak ditemukan." }, { status: 400 });
  }

  try {
    const extracted = await extractTextFromFile(file);
    const text = extracted.text.slice(0, MAX_TEXT_CHARS);
    return NextResponse.json({
      name: file.name,
      mime: extracted.mime,
      size: file.size,
      text,
      truncated: extracted.text.length > MAX_TEXT_CHARS,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal membaca file." },
      { status: 400 },
    );
  }
}
