"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { apiJson } from "@/lib/api";
import type { WhitelistRow } from "@/lib/admin-types";

function fmtWaktu(s: string | null): string {
  if (!s) return "—";
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : s;
}

export default function WhitelistCard() {
  const [list, setList] = useState<WhitelistRow[]>([]);
  const [email, setEmail] = useState("");
  const [catatan, setCatatan] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      try {
        const res = await apiJson<{ whitelist: WhitelistRow[] }>("/api/admin/whitelist");
        if (cancelled) return;
        setList(res.whitelist);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Gagal memuat whitelist.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  const reload = useCallback(async () => {
    const res = await apiJson<{ whitelist: WhitelistRow[] }>("/api/admin/whitelist");
    setList(res.whitelist);
  }, []);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiJson<{ entry: WhitelistRow }>("/api/admin/whitelist", {
        method: "POST",
        body: JSON.stringify({ email, catatan }),
      });
      setEmail("");
      setCatatan("");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah whitelist.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: WhitelistRow) {
    if (busy) return;
    if (!window.confirm(`Hapus ${row.email} dari whitelist?`)) return;
    setBusy(true);
    setError(null);
    try {
      await apiJson<{ ok: true }>(`/api/admin/whitelist?email=${encodeURIComponent(row.email)}`, {
        method: "DELETE",
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus whitelist.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 rounded-[16px] border border-line bg-surface">
      <div className="border-b border-line p-3">
        <h2 className="text-[15px] font-semibold tracking-tight text-ink">Whitelist email</h2>
        <p className="mt-0.5 text-[12px] text-muted">
          Email di daftar ini langsung aktif saat mendaftar (tanpa menunggu persetujuan).
        </p>
      </div>

      {error && (
        <p role="alert" className="mx-3 mt-3 rounded-[12px] border border-line bg-surface px-3 py-2 text-[12.5px] text-ink">
          {error}
        </p>
      )}

      <form onSubmit={add} className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="nama@kampus.ac.id"
          aria-label="Email whitelist"
          className="h-10 min-w-[200px] flex-1 rounded-[10px] border border-line bg-bg px-2.5 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <input
          value={catatan}
          onChange={(e) => setCatatan(e.target.value)}
          placeholder="Catatan (opsional)"
          aria-label="Catatan whitelist"
          maxLength={255}
          className="h-10 min-w-[160px] flex-1 rounded-[10px] border border-line bg-bg px-2.5 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 text-[13px] text-ink transition-colors hover:border-ink/25 disabled:opacity-50"
        >
          <Plus size={14} aria-hidden="true" />
          Tambah
        </button>
      </form>

      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line text-[11.5px] uppercase tracking-wide text-muted">
              <th className="px-3 py-2.5 font-medium">Email</th>
              <th className="px-3 py-2.5 font-medium">Catatan</th>
              <th className="px-3 py-2.5 font-medium">Ditambah</th>
              <th className="px-3 py-2.5 text-right font-medium">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading && list.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-[13px] text-muted">
                  Memuat whitelist...
                </td>
              </tr>
            )}
            {!loading && list.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-[13px] text-muted">
                  Belum ada email whitelist.
                </td>
              </tr>
            )}
            {list.map((row) => (
              <tr key={row.email} className="border-b border-line/70 last:border-b-0 hover:bg-surface2/60">
                <td className="break-all px-3 py-2.5 text-[12.5px] text-ink">{row.email}</td>
                <td className="px-3 py-2.5 text-[12px] text-muted">{row.catatan || "—"}</td>
                <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[12px] text-muted">
                  {fmtWaktu(row.createdAt)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => remove(row)}
                    disabled={busy}
                    aria-label={`Hapus ${row.email} dari whitelist`}
                    title="Hapus dari whitelist"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface2 hover:text-ink disabled:opacity-40"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
