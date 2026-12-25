import { NextResponse } from "next/server";
import { logAdmin } from "@/src/server/admin-store";
import { adminGuard, dbFail, originFail } from "@/src/server/http";
import { getSettings, saveSettings } from "@/src/server/settings";

export async function GET() {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;

  try {
    return NextResponse.json({ settings: await getSettings() });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}

const ALLOWED = [
  "defaultKuotaHarian",
  "defaultKuotaBulanan",
  "batasLampiran",
  "batasPesanMenit",
  "pengumuman",
  "maintenance",
  "domainDaftar",
] as const;

export async function PUT(request: Request) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;
  const cross = originFail(request);
  if (cross) return cross;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  for (const key of ALLOWED) {
    if (body[key] !== undefined) patch[key] = body[key];
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Tidak ada perubahan." }, { status: 400 });
  }

  try {
    const settings = await saveSettings(patch);
    await logAdmin(guard.user, "settings.update", {
      targetType: "settings",
      detail: Object.entries(patch)
        .map(([key, value]) => `${key}=${String(value).slice(0, 60)}`)
        .join(" "),
    });
    return NextResponse.json({ settings });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
