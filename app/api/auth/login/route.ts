import { NextResponse } from "next/server";
import { one, exec } from "@/src/server/db";
import { verifyPassword } from "@/src/server/crypto";
import { startSession } from "@/src/server/auth";
import { dbFail } from "@/src/server/http";

interface Row {
  id: number;
  email: string;
  nama: string;
  role: "admin" | "member";
  status: string;
  password_hash: string | null;
}

export async function POST(request: Request) {
  let body: { email?: string; password?: string };
  try {
    body = (await request.json()) as { email?: string; password?: string };
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  if (!email || !password) {
    return NextResponse.json({ error: "Email dan password wajib diisi." }, { status: 400 });
  }

  try {
    const user = await one<Row>(
      `SELECT id, email, nama, role, status, password_hash FROM users WHERE email = ? LIMIT 1`,
      [email],
    );

    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json({ error: "Email atau password salah." }, { status: 401 });
    }
    if (user.status === "pending") {
      return NextResponse.json(
        { error: "Akun masih menunggu persetujuan admin. Coba lagi nanti." },
        { status: 403 },
      );
    }
    if (user.status !== "aktif") {
      return NextResponse.json(
        { error: "Akun diblokir. Hubungi admin DSC untuk membuka akses." },
        { status: 403 },
      );
    }

    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    await startSession(user.id, ip, request.headers.get("user-agent"));
    await exec(`UPDATE users SET last_login = NOW() WHERE id = ?`, [user.id]);

    return NextResponse.json({
      user: { id: user.id, email: user.email, nama: user.nama, role: user.role },
    });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
