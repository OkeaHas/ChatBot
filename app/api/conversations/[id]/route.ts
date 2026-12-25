import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import {
  deleteConversation,
  getConversation,
  listMessages,
  updateConversation,
} from "@/src/server/chat-store";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: Ctx) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });

  const { id } = await params;
  const convId = Number(id);
  if (!Number.isFinite(convId)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  const conversation = await getConversation(user.id, convId);
  if (!conversation) return NextResponse.json({ error: "Percakapan tidak ditemukan." }, { status: 404 });

  const messages = await listMessages(convId);
  return NextResponse.json({ conversation, messages });
}

export async function PATCH(request: Request, { params }: Ctx) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });

  const { id } = await params;
  const convId = Number(id);
  if (!Number.isFinite(convId)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  let body: {
    title?: string;
    pinned?: boolean;
    modelId?: string;
    systemPrompt?: string;
    temperature?: number;
    archived?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const ok = await updateConversation(user.id, convId, body);
  if (!ok) return NextResponse.json({ error: "Tidak ada perubahan / tidak ditemukan." }, { status: 404 });
  const conversation = await getConversation(user.id, convId);
  return NextResponse.json({ conversation });
}

export async function DELETE(_request: Request, { params }: Ctx) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });

  const { id } = await params;
  const convId = Number(id);
  if (!Number.isFinite(convId)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  const ok = await deleteConversation(user.id, convId);
  if (!ok) return NextResponse.json({ error: "Percakapan tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
