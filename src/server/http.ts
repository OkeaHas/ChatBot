import { NextResponse } from "next/server";
import { dbErrorResponse } from "./db";

export function dbFail(err: unknown): NextResponse | null {
  const mapped = dbErrorResponse(err);
  if (!mapped) return null;
  return NextResponse.json(mapped.body, { status: mapped.status });
}
