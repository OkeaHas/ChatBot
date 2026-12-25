import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { DEFAULT_MODEL_ID } from "@/lib/models";
import { createConversation, getConversation, listConversations } from "@/src/server/chat-store";
import { dbFail } from "@/src/server/http";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const conversations = await listConversations(user.id);
    return NextResponse.json({ conversations });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });

    let body: { title?: string; modelId?: string; systemPrompt?: string; temperature?: number };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      body = {};
    }

    const id = await createConversation(user.id, {
      title: (body.title ?? "Percakapan baru").trim() || "Percakapan baru",
      modelId: body.modelId ?? process.env.AI_DEFAULT_MODEL ?? DEFAULT_MODEL_ID,
      systemPrompt: body.systemPrompt ?? "",
      temperature: typeof body.temperature === "number" ? body.temperature : 0.7,
    });
    const conversation = await getConversation(user.id, id);
    return NextResponse.json({ conversation }, { status: 201 });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
