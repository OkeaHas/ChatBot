"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Gagal masuk. Coba lagi.");
        setBusy(false);
        return;
      }
      window.location.replace("/");
    } catch {
      setError("Tidak bisa menghubungi server. Cek koneksi lalu coba lagi.");
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-full place-items-center px-4 py-10">
      <form
        onSubmit={submit}
        className="glass-surface w-full max-w-sm rounded-[16px] border border-line bg-surface p-5"
      >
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
            <h1 className="text-[16px] font-extrabold tracking-tight text-ink">Masuk ke ChatDSC</h1>
            <p className="text-[12px] text-muted">Ruang kerja AI Developer Student Club</p>
          </div>
        </div>

        <div className="mt-5">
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
            className="mt-1 h-11 w-full rounded-[10px] border border-line bg-bg px-3 text-[14px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </div>

        <div className="mt-3">
          <label htmlFor="password" className="block text-[12.5px] font-medium text-ink">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password akun DSC"
            className="mt-1 h-11 w-full rounded-[10px] border border-line bg-bg px-3 text-[14px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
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
          {busy ? "Memeriksa..." : "Masuk"}
        </button>

        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Lupa password? Minta reset ke admin. Belum punya akun?{" "}
          <Link href="/register" className="font-medium text-ink underline underline-offset-2">
            Daftar
          </Link>
        </p>
      </form>
    </main>
  );
}
