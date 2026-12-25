import { NextResponse } from "next/server";
import { endSession } from "@/src/server/auth";

export async function POST() {
  await endSession();
  return NextResponse.json({ ok: true });
}
