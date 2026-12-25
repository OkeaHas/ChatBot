import { NextResponse } from "next/server";
import { getWhitelistEntry } from "@/src/server/admin-store";
import { hashPassword } from "@/src/server/crypto";
import { exec, one } from "@/src/server/db";
import { dbFail } from "@/src/server/http";
import { checkRateLimit } from "@/src/server/rate-limit";
import { domainAllowed, getSettings } from "@/src/server/settings";

interface Body {
  email?: unknown;
  nama?: unknown;
  password?: unknown;
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rate = checkRateLimit(`register:${ip}`, 5, 10 * 60_000);
  if (!rate.ok) {
    const menit = Math.max(1, Math.ceil(rate.retryAfter / 60));
    return NextResponse.json(
      { error: `Terlalu banyak percobaan pendaftaran. Coba lagi dalam ${menit} menit.` },
      { status: 429, headers: { "Retry-After": String(rate.retryAfter) } },
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const nama = String(body.nama ?? "").trim().slice(0, 120);
  const password = String(body.password ?? "");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) {
    return NextResponse.json({ error: "Email tidak valid." }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "Password minimal 8 karakter." }, { status: 400 });
  }

  try {
    const settings = await getSettings();
    // Whitelist admin = langsung aktif, termasuk kalau domainnya di luar daftar domain.
    const white = await getWhitelistEntry(email);
    if (!white && !domainAllowed(email, settings.domainDaftar)) {
      return NextResponse.json(
        {
          error: `Pendaftaran saat ini hanya untuk email domain: ${settings.domainDaftar}.`,
        },
        { status: 400 },
      );
    }

    const existing = await one<{ id: number; status: string }>(
      `SELECT id, status FROM users WHERE email = ? LIMIT 1`,
      [email],
    );
    if (existing) {
      if (existing.status === "pending") {
        return NextResponse.json(
          { error: "Email ini sudah mendaftar dan masih menunggu persetujuan admin." },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { error: "Email sudah terdaftar. Silakan masuk, atau hubungi admin kalau lupa password." },
        { status: 409 },
      );
    }

    const status: "aktif" | "pending" = white ? "aktif" : "pending";

    await exec(
      `INSERT INTO users (email, password_hash, nama, role, status, kuota_harian, kuota_bulanan)
       VALUES (?, ?, ?, 'member', ?, ?, ?)`,
      [
        email,
        hashPassword(password),
        nama,
        status,
        settings.defaultKuotaHarian,
        settings.defaultKuotaBulanan,
      ],
    );

    return NextResponse.json(
      {
        ok: true,
        status,
        message: white
          ? "Pendaftaran berhasil. Email kamu ada di daftar undangan, akun langsung aktif — silakan masuk."
          : "Pendaftaran terkirim. Tunggu persetujuan admin, lalu masuk.",
      },
      { status: 201 },
    );
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
