import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { listModels } from "@/src/server/chat-store";
import { aiConfigured, listGatewayModels } from "@/src/server/router";
import { dbFail } from "@/src/server/http";
import type { ModelInfo } from "@/lib/types";

// Metadata cadangan untuk model gateway yang belum terdaftar di tabel `models`.
function inferModel(id: string): ModelInfo {
  return {
    id,
    label: id,
    owner: "gateway DSC",
    contextWindow: 128_000,
    maxOutput: 32_768,
    vision: false,
    tools: false,
    reasoning: /deepseek|reason|think|r1|qwq/i.test(id),
    note: "Model dari gateway DSC",
  };
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });

    const [dbModels, gatewayIds] = await Promise.all([
      listModels().catch(() => [] as ModelInfo[]),
      listGatewayModels(),
    ]);

    // Gateway adalah sumber kebenaran: hanya model yang benar-benar dilayani
    // yang ditampilkan; metadata diambil dari DB kalau id-nya cocok.
    const models =
      gatewayIds.length > 0
        ? gatewayIds.map((id) => dbModels.find((m) => m.id === id) ?? inferModel(id))
        : dbModels;

    return NextResponse.json({ models, aiConfigured: aiConfigured() });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
