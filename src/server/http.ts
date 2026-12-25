import { NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "./auth";
import { dbErrorResponse } from "./db";

export function dbFail(err: unknown): NextResponse | null {
  const mapped = dbErrorResponse(err);
  if (!mapped) return null;
  return NextResponse.json(mapped.body, { status: mapped.status });
}

export type AdminGuard = { user: SessionUser } | { response: NextResponse };

export async function adminGuard(): Promise<AdminGuard> {
  const user = await getSessionUser();
  if (!user) return { response: NextResponse.json({ error: "Belum login." }, { status: 401 }) };
  if (user.role !== "admin") {
    return { response: NextResponse.json({ error: "Khusus admin." }, { status: 403 }) };
  }
  return { user };
}

// Mutasi dari origin lain ditolak (CSRF). Request tanpa Origin (curl/server) dibiarkan.
export function originFail(request: Request): NextResponse | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  const host = request.headers.get("host");
  if (!host) return null;
  try {
    if (new URL(origin).host === host) return null;
  } catch {
    // origin tidak bisa diparse: anggap asing
  }
  return NextResponse.json({ error: "Asal permintaan tidak diizinkan." }, { status: 403 });
}
