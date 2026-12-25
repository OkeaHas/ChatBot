import { NextResponse } from "next/server";
import { listAdminLogs } from "@/src/server/admin-store";
import { adminGuard, dbFail } from "@/src/server/http";

export async function GET(request: Request) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;

  const limitParam = Number(new URL(request.url).searchParams.get("limit") ?? 100);
  const limit = Number.isFinite(limitParam) ? limitParam : 100;

  try {
    const logs = await listAdminLogs(limit);
    return NextResponse.json({ logs });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
