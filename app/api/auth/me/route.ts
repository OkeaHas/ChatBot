import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { getQuota } from "@/src/server/chat-store";
import { aiConfigured } from "@/src/server/router";
import { getSettings } from "@/src/server/settings";
import { dbFail } from "@/src/server/http";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const [quota, settings] = await Promise.all([getQuota(user.id), getSettings()]);
    return NextResponse.json({
      user: { id: String(user.id), email: user.email, nama: user.nama, role: user.role },
      quota,
      aiConfigured: aiConfigured(),
      notice: settings.pengumuman,
      maintenance: settings.maintenance,
    });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
