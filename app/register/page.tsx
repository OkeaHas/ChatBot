"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";

export default function RegisterPage() {
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ulangi, setUlangi] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (password.length < 8) {
      setError("Password minimal 8 karakter.");
      return;
    }
    if (password !== ulangi) {
      setError("Password dan ulangi password tidak sama.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama, email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setError(data.error ?? "Pendaftaran gagal. Coba lagi.");
        setBusy(false);
        return;
      }
      setDone(data.message ?? "Pendaftaran terkirim.");
      setBusy(false);
    } catch {
      setError("Tidak bisa menghubungi server. Cek koneksi lalu coba lagi.");
      setBusy(false);
    }
  }

  const inputClass =
    "mt-1 h-11 w-full rounded-[10px] border border-line bg-bg px-3 text-[14px] text-ink placeholder:text-muted focus:border-accent focus:outline-none";

  return (
    <main className="grid min-h-full place-items-center px-4 py-10">
      <div className="glass-surface w-full max-w-sm rounded-[16px] border border-line bg-surface p-5">
        <div className="flex items-center gap-2.5">
          <Image
            src="/logo-dsc.png"
            alt="Logo Developer Student Club"
            width={36}
            height={36}
            priority
            className="h-9 w-9 shrink-0 rounded-[8px] object-contain"
          />
          <div>
            <h1 className="text-[16px] font-extrabold tracking-tight text-ink">Daftar ChatDSC</h1>
            <p className="text-[12px] text-muted">Ruang kerja AI Developer Student Club</p>
          </div>
        </div>

        {done ? (
          <>
            <p className="mt-5 text-[13px] leading-relaxed text-ink" role="status">
              {done}
            </p>
            <Link
              href="/login"
              className="mt-5 flex h-11 w-full items-center justify-center rounded-[10px] bg-accent text-[14px] font-medium text-accentOn transition-opacity hover:opacity-90"
            >
              Ke halaman masuk
            </Link>
          </>
        ) : (
          <form onSubmit={submit}>
            <div className="mt-5">
              <label htmlFor="nama" className="block text-[12.5px] font-medium text-ink">
                Nama
              </label>
              <input
                id="nama"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Nama tampilan"
                maxLength={120}
                className={inputClass}
              />
            </div>

            <div className="mt-3">
              <label htmlFor="email" className="block text-[12.5px] font-medium text-ink">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@kampus.ac.id"
                className={inputClass}
              />
            </div>

            <div className="mt-3">
              <label htmlFor="password" className="block text-[12.5px] font-medium text-ink">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className={inputClass}
              />
            </div>

            <div className="mt-3">
              <label htmlFor="ulangi" className="block text-[12.5px] font-medium text-ink">
                Ulangi password
              </label>
              <input
                id="ulangi"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={ulangi}
                onChange={(e) => setUlangi(e.target.value)}
                placeholder="Ketik ulang password"
                className={inputClass}
              />
            </div>

            {error && (
              <p className="mt-3 text-[12.5px] leading-relaxed text-ink" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-5 h-11 w-full rounded-[10px] bg-accent text-[14px] font-medium text-accentOn transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Mendaftar..." : "Daftar"}
            </button>
          </form>
        )}

        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Akun baru masuk daftar tunggu dan aktif setelah disetujui admin (email undangan admin
          langsung aktif). Sudah punya akun?{" "}
          <Link href="/login" className="font-medium text-ink underline underline-offset-2">
            Masuk
          </Link>
        </p>
      </div>
    </main>
  );
}
