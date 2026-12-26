import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { deleteMemory, listMemories } from "@/src/server/memory";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  const memories = await listMemories(user.id, 200);
  return NextResponse.json({ memories });
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });

  const id = Number(new URL(request.url).searchParams.get("id") ?? 0);
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }
  const ok = await deleteMemory(user.id, id);
  if (!ok) return NextResponse.json({ error: "Memori tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
