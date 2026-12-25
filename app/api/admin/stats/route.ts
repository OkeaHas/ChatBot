import { NextResponse } from "next/server";
import { getStats } from "@/src/server/admin-store";
import { adminGuard, dbFail } from "@/src/server/http";

export async function GET() {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;

  try {
    return NextResponse.json({ stats: await getStats() });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
