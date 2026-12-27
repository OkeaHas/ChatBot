"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import ModelsPanel from "./models-panel";
import SettingsPanel from "./settings-panel";
import UsagePanel from "./usage-panel";
import WhitelistCard from "./whitelist-card";
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { apiJson, type MeResponse } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import type {
  AdminCredential,
  AdminStats,
  AdminUser,
  UserRole,
  UserStatus,
} from "@/lib/admin-types";

const STATUS_LABEL: Record<UserStatus, string> = {
  aktif: "Aktif",
  pending: "Menunggu",
  blokir: "Diblokir",
};

const ROLE_LABEL: Record<UserRole, string> = { admin: "Admin", member: "Anggota" };

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

function fmtWaktu(s: string | null): string {
  if (!s) return "—";
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : s;
}

function statusPill(s: UserStatus): string {
  if (s === "aktif") return "border-accent/40 bg-accent/10 text-accent";
  if (s === "pending") return "border-line bg-surface2 text-ink";
  return "border-line bg-surface2 text-muted";
}

function KuotaCell({ terpakai, batas }: { terpakai: number; batas: number }) {
  if (batas <= 0) return <span className="text-[12.5px] text-muted">Tanpa batas</span>;
  const pct = Math.min(100, Math.round((terpakai / batas) * 100));
  const high = pct >= 80;
  return (
    <div className="min-w-[130px]">
      <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
        <span className={high ? "font-medium text-accent" : "text-ink"}>{fmt(terpakai)}</span>
        <span className="text-muted">/ {fmt(batas)}</span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface2">
        <div
          className={high ? "h-full bg-accent" : "h-full bg-ink/40"}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-[16px] border border-line bg-surface p-4">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="mt-1 font-mono text-[22px] font-medium leading-none text-ink">{value}</p>
      {sub && <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{sub}</p>}
    </div>
  );
}

type DialogState = { mode: "add" } | { mode: "edit"; user: AdminUser } | null;

export default function AdminPanel() {
  const [admin, setAdmin] = useState<{ id: string; email: string; nama: string } | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [credential, setCredential] = useState<AdminCredential | null>(null);
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [tab, setTab] = useState<"anggota" | "pemakaian" | "model" | "pengaturan">("anggota");

  // Cek sesi + role di klien: halaman /admin sengaja dirender statis (tanpa DB di SSR).
  useEffect(() => {
    let cancelled = false;
    async function check() {
      try {
        const me = await apiJson<MeResponse>("/api/auth/me");
        if (cancelled) return;
        if (me.user.role !== "admin") {
          window.location.replace("/");
          return;
        }
        setAdmin({ id: me.user.id, email: me.user.email, nama: me.user.nama });
      } catch {
        // 401 sudah diarahkan ke /login oleh apiJson
      }
    }
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!admin) return;
    let cancelled = false;
    async function load() {
      setError(null);
      try {
        const params = new URLSearchParams();
        if (debounced.trim()) params.set("q", debounced.trim());
        if (statusFilter) params.set("status", statusFilter);
        if (roleFilter) params.set("role", roleFilter);
        const qs = params.toString();
        const [statsRes, usersRes] = await Promise.all([
          apiJson<{ stats: AdminStats }>("/api/admin/stats"),
          apiJson<{ users: AdminUser[] }>(`/api/admin/users${qs ? `?${qs}` : ""}`),
        ]);
        if (cancelled) return;
        setStats(statsRes.stats);
        setUsers(usersRes.users);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Gagal memuat data.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [admin, debounced, statusFilter, roleFilter, reloadKey]);

  const refresh = useCallback(() => setReloadKey((k) => k + 1), []);

  async function copyCredential() {
    if (!credential) return;
    const ok = await copyText(`Email: ${credential.email}\nPassword: ${credential.password}`);
    setCopied(ok);
    if (ok) setTimeout(() => setCopied(false), 2000);
  }

  async function revokeSessions(u: AdminUser) {
    if (!window.confirm(`Keluarkan ${u.email} dari semua perangkat?`)) return;
    setActionBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ dihapus: number }>(`/api/admin/users/${u.id}/sessions`, {
        method: "DELETE",
      });
      setNotice(`Sesi ${u.email} dicabut (${res.dihapus} sesi aktif).`);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mencabut sesi.");
    } finally {
      setActionBusy(false);
    }
  }

  async function setStatus(u: AdminUser, status: "aktif" | "blokir") {
    if (status === "blokir" && !window.confirm(`Tolak pendaftaran ${u.email}?`)) return;
    setActionBusy(true);
    setError(null);
    try {
      await apiJson<{ user: AdminUser }>(`/api/admin/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(
        status === "aktif"
          ? `${u.email} disetujui. Sekarang bisa login.`
          : `Pendaftaran ${u.email} ditolak.`,
      );
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah status.");
    } finally {
      setActionBusy(false);
    }
  }

  async function resetPassword(u: AdminUser) {
    if (!window.confirm(`Reset password ${u.email}? Semua sesinya ikut keluar.`)) return;
    setActionBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ password: string }>(`/api/admin/users/${u.id}/password`, {
        method: "POST",
      });
      setCredential({ email: u.email, password: res.password, label: "Password baru" });
      setNotice(`Password ${u.email} sudah direset. Salin sekarang — tidak ditampilkan lagi.`);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mereset password.");
    } finally {
      setActionBusy(false);
    }
  }

  const activeFilters = Boolean(query.trim() || statusFilter || roleFilter);

  if (!admin) {
    return (
      <main className="grid h-full place-items-center px-6 text-center">
        <p className="text-[13.5px] text-muted">Memeriksa akses admin...</p>
      </main>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-bg px-3 sm:px-4">
        <Link
          href="/"
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-2.5 text-[13px] text-ink transition-colors hover:border-ink/25"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          Kembali ke chat
        </Link>
        <div className="ml-auto flex items-center gap-2 text-[13px] text-muted">
          <span className="truncate" title={admin.email}>
            {admin.nama || admin.email}
          </span>
        </div>
      </header>

      <main className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl px-3 py-6 sm:px-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-[24px] font-semibold leading-tight tracking-tight text-ink">
                Panel admin
              </h1>
              <p className="mt-1 text-[13px] text-muted">
                Anggota, kuota token, dan sesi login ChatDSC.
              </p>
            </div>
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              aria-label="Muat ulang data"
              title="Muat ulang data"
              className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-line bg-surface text-muted transition-colors hover:border-ink/25 hover:text-ink disabled:opacity-50"
            >
              <RefreshCw size={15} aria-hidden="true" />
            </button>
          </div>

          <div role="tablist" aria-label="Bagian panel admin" className="mt-4 flex gap-1">
            {(
              [
                { id: "anggota", label: "Anggota" },
                { id: "pemakaian", label: "Pemakaian" },
                { id: "model", label: "Model" },
                { id: "pengaturan", label: "Pengaturan" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`h-9 rounded-[10px] px-3 text-[13px] transition-colors ${
                  tab === t.id
                    ? "border border-line bg-surface2 font-medium text-ink"
                    : "border border-transparent text-muted hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {credential && (
            <div className="mt-4 rounded-[16px] border border-accent/40 bg-accent/10 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium text-ink">{credential.label}</p>
                  <p className="mt-0.5 break-all text-[12.5px] text-muted">
                    {credential.email} · tampil sekali, salin sekarang
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCredential(null)}
                  aria-label="Tutup kredensial"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface2 hover:text-ink"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <code className="rounded-[8px] border border-line bg-surface px-2.5 py-1.5 font-mono text-[13.5px] text-ink">
                  {credential.password}
                </code>
                <button
                  type="button"
                  onClick={copyCredential}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-2.5 text-[12.5px] text-ink transition-colors hover:border-ink/25"
                >
                  <Copy size={14} aria-hidden="true" />
                  {copied ? "Tersalin" : "Salin email + password"}
                </button>
              </div>
            </div>
          )}

          {notice && !credential && (
            <p className="mt-4 rounded-[12px] border border-line bg-surface px-3 py-2 text-[12.5px] text-ink">
              {notice}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-[12px] border border-line bg-surface px-3 py-2 text-[12.5px] leading-relaxed text-ink"
            >
              {error}
            </p>
          )}

          {tab === "anggota" && (
            <>
          <section className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Anggota"
              value={fmt(stats?.total ?? 0)}
              sub={
                stats
                  ? `Aktif ${stats.aktif} · Menunggu ${stats.pending} · Diblokir ${stats.blokir}`
                  : undefined
              }
            />
            <StatCard
              label="Aktif hari ini"
              value={fmt(stats?.aktifHariIni ?? 0)}
              sub={stats ? `Total percakapan: ${fmt(stats.percakapan)}` : undefined}
            />
            <StatCard
              label="Token hari ini"
              value={fmt(stats?.tokenHariIni ?? 0)}
              sub={stats ? `7 hari: ${fmt(stats.token7Hari)} · 30 hari: ${fmt(stats.token30Hari)}` : undefined}
            />
            <StatCard
              label="Mendekati kuota (≥80%)"
              value={fmt(stats?.mendekatiKuota ?? 0)}
              sub="Anggota aktif dengan kuota harian hampir habis"
            />
          </section>

          <section className="mt-5 rounded-[16px] border border-line bg-surface">
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
              <h2 className="mr-auto text-[15px] font-semibold tracking-tight text-ink">Anggota</h2>
              <div className="relative w-full sm:w-[220px]">
                <Search
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari email atau nama"
                  aria-label="Cari anggota"
                  className="h-10 w-full rounded-[10px] border border-line bg-bg pl-8 pr-2.5 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter status"
                className="h-10 rounded-[10px] border border-line bg-bg px-2.5 text-[13px] text-ink focus:border-accent focus:outline-none"
              >
                <option value="">Semua status</option>
                <option value="aktif">Aktif</option>
                <option value="pending">Menunggu</option>
                <option value="blokir">Diblokir</option>
              </select>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter role"
                className="h-10 rounded-[10px] border border-line bg-bg px-2.5 text-[13px] text-ink focus:border-accent focus:outline-none"
              >
                <option value="">Semua role</option>
                <option value="member">Anggota</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="button"
                onClick={() => setDialog({ mode: "add" })}
                className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-accent px-3 text-[13px] font-medium text-accentOn transition-opacity hover:opacity-90"
              >
                <Plus size={15} aria-hidden="true" />
                Tambah anggota
              </button>
            </div>

            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line text-[11.5px] uppercase tracking-wide text-muted">
                    <th className="px-3 py-2.5 font-medium">Anggota</th>
                    <th className="px-3 py-2.5 font-medium">Role</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Kuota harian</th>
                    <th className="px-3 py-2.5 font-medium">Kuota bulanan</th>
                    <th className="px-3 py-2.5 font-medium">Sesi</th>
                    <th className="px-3 py-2.5 font-medium">Login terakhir</th>
                    <th className="px-3 py-2.5 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && users.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-3 py-8 text-center text-[13px] text-muted">
                        Memuat anggota...
                      </td>
                    </tr>
                  )}
                  {!loading && users.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-3 py-8 text-center text-[13px] text-muted">
                        {activeFilters ? "Tidak ada anggota yang cocok dengan filter." : "Belum ada anggota."}
                      </td>
                    </tr>
                  )}
                  {users.map((u) => (
                    <tr
                      key={u.id}
                      className="border-b border-line/70 align-top last:border-b-0 hover:bg-surface2/60"
                    >
                      <td className="px-3 py-3">
                        <p className="text-[13.5px] font-medium text-ink">
                          {u.nama || "—"}
                          {u.id === admin.id && (
                            <span className="ml-1.5 text-[11.5px] font-normal text-muted">(kamu)</span>
                          )}
                        </p>
                        <p className="mt-0.5 break-all text-[12px] text-muted">{u.email}</p>
                      </td>
                      <td className="px-3 py-3">
                        <span className="rounded-full border border-line bg-surface2 px-2 py-0.5 text-[11.5px] text-ink">
                          {ROLE_LABEL[u.role]}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11.5px] ${statusPill(u.status)}`}
                        >
                          {STATUS_LABEL[u.status]}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <KuotaCell terpakai={u.terpakaiHarian} batas={u.kuotaHarian} />
                      </td>
                      <td className="px-3 py-3">
                        <KuotaCell terpakai={u.terpakaiBulanan} batas={u.kuotaBulanan} />
                      </td>
                      <td className="px-3 py-3 text-[12.5px] text-ink">
                        {u.sesiAktif > 0 ? fmt(u.sesiAktif) : "—"}
                      </td>
                      <td className="px-3 py-3 text-[12.5px] text-muted">{fmtWaktu(u.lastLogin)}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {u.status === "pending" && (
                            <>
                              <button
                                type="button"
                                onClick={() => setStatus(u, "aktif")}
                                disabled={actionBusy}
                                aria-label={`Setujui ${u.email}`}
                                title="Setujui pendaftaran"
                                className="flex h-8 w-8 items-center justify-center rounded-[8px] text-accent transition-colors hover:bg-accent/10 disabled:opacity-40"
                              >
                                <Check size={15} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setStatus(u, "blokir")}
                                disabled={actionBusy}
                                aria-label={`Tolak ${u.email}`}
                                title="Tolak pendaftaran"
                                className="flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface2 hover:text-ink disabled:opacity-40"
                              >
                                <X size={15} aria-hidden="true" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setDialog({ mode: "edit", user: u })}
                            aria-label={`Edit ${u.email}`}
                            title="Edit anggota"
                            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface2 hover:text-ink"
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => resetPassword(u)}
                            disabled={actionBusy}
                            aria-label={`Reset password ${u.email}`}
                            title="Reset password"
                            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface2 hover:text-ink disabled:opacity-40"
                          >
                            <KeyRound size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => revokeSessions(u)}
                            disabled={actionBusy || u.sesiAktif === 0}
                            aria-label={`Paksa logout ${u.email}`}
                            title={u.sesiAktif === 0 ? "Tidak ada sesi aktif" : "Paksa logout semua perangkat"}
                            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface2 hover:text-ink disabled:opacity-40"
                          >
                            <LogOut size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p className="mt-4 text-[11.5px] leading-relaxed text-muted">
            Kuota 0 artinya tanpa batas. Reset password dan paksa logout langsung mengakhiri sesi
            anggota di semua perangkat.
          </p>
          <WhitelistCard />
            </>
          )}

          {tab === "pemakaian" && <UsagePanel />}
          {tab === "model" && <ModelsPanel />}
          {tab === "pengaturan" && <SettingsPanel />}
        </div>
      </main>

      {dialog && (
        <UserDialog
          dialog={dialog}
          selfId={admin.id}
          onClose={() => setDialog(null)}
          onSaved={(cred, message) => {
            setDialog(null);
            if (cred) setCredential(cred);
            setNotice(message);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function UserDialog({
  dialog,
  selfId,
  onClose,
  onSaved,
}: {
  dialog: { mode: "add" } | { mode: "edit"; user: AdminUser };
  selfId: string;
  onClose: () => void;
  onSaved: (credential: AdminCredential | null, message: string) => void;
}) {
  const editing = dialog.mode === "edit" ? dialog.user : null;
  const isSelf = editing ? editing.id === selfId : false;

  const [email, setEmail] = useState(editing?.email ?? "");
  const [nama, setNama] = useState(editing?.nama ?? "");
  const [role, setRole] = useState<UserRole>(editing?.role ?? "member");
  const [status, setStatus] = useState<UserStatus>(editing?.status ?? "aktif");
  const [kuotaHarian, setKuotaHarian] = useState(String(editing?.kuotaHarian ?? 200000));
  const [kuotaBulanan, setKuotaBulanan] = useState(String(editing?.kuotaBulanan ?? 3000000));
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    const body = {
      nama: nama.trim(),
      role,
      status,
      kuotaHarian: Number(kuotaHarian || 0),
      kuotaBulanan: Number(kuotaBulanan || 0),
    };

    try {
      if (dialog.mode === "add") {
        const res = await apiJson<{ user: AdminUser; password: string }>("/api/admin/users", {
          method: "POST",
          body: JSON.stringify({
            ...body,
            email: email.trim(),
            password: password.trim() || undefined,
          }),
        });
        onSaved(
          { email: res.user.email, password: res.password, label: "Anggota baru dibuat" },
          `Anggota ${res.user.email} dibuat.`,
        );
      } else {
        const res = await apiJson<{ user: AdminUser }>(`/api/admin/users/${dialog.user.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        onSaved(null, `Perubahan ${res.user.email} disimpan.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
      setBusy(false);
    }
  }

  const inputClass =
    "mt-1 h-10 w-full rounded-[10px] border border-line bg-bg px-2.5 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-60";
  const labelClass = "block text-[12.5px] font-medium text-ink";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editing ? "Edit anggota" : "Tambah anggota"}
        className="scroll-thin max-h-full w-full max-w-md overflow-y-auto rounded-[16px] border border-line bg-surface p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold tracking-tight text-ink">
              {editing ? "Edit anggota" : "Tambah anggota"}
            </h2>
            <p className="mt-0.5 text-[12px] text-muted">
              {editing
                ? "Ubah nama, role, status, dan batas token."
                : "Password dibuat otomatis dan ditampilkan sekali, kecuali kamu isi sendiri."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface2 hover:text-ink"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={submit} className="mt-4">
          <label className={labelClass} htmlFor="adm-email">
            Email
          </label>
          <input
            id="adm-email"
            type="email"
            required
            disabled={Boolean(editing)}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@kampus.ac.id"
            className={inputClass}
          />

          <label className={`${labelClass} mt-3`} htmlFor="adm-nama">
            Nama
          </label>
          <input
            id="adm-nama"
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            placeholder="Nama tampilan"
            maxLength={120}
            className={inputClass}
          />

          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="adm-role">
                Role
              </label>
              <select
                id="adm-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                disabled={isSelf}
                className={inputClass}
              >
                <option value="member">Anggota</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="adm-status">
                Status
              </label>
              <select
                id="adm-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as UserStatus)}
                disabled={isSelf}
                className={inputClass}
              >
                <option value="aktif">Aktif</option>
                <option value="pending">Menunggu</option>
                <option value="blokir">Diblokir</option>
              </select>
            </div>
          </div>
          {isSelf && (
            <p className="mt-1.5 text-[11.5px] text-muted">
              Role dan status akun sendiri tidak bisa diubah dari sini.
            </p>
          )}

          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="adm-harian">
                Kuota harian
              </label>
              <input
                id="adm-harian"
                type="number"
                min={0}
                step={1000}
                value={kuotaHarian}
                onChange={(e) => setKuotaHarian(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="adm-bulanan">
                Kuota bulanan
              </label>
              <input
                id="adm-bulanan"
                type="number"
                min={0}
                step={1000}
                value={kuotaBulanan}
                onChange={(e) => setKuotaBulanan(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
          <p className="mt-1.5 text-[11.5px] text-muted">Token per periode. 0 = tanpa batas.</p>

          {!editing && (
            <>
              <label className={`${labelClass} mt-3`} htmlFor="adm-pass">
                Password (opsional)
              </label>
              <input
                id="adm-pass"
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kosongkan untuk dibuat otomatis"
                autoComplete="new-password"
                className={inputClass}
              />
            </>
          )}

          {error && (
            <p role="alert" className="mt-3 text-[12.5px] leading-relaxed text-ink">
              {error}
            </p>
          )}

          <div className="mt-5 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-[10px] px-3 text-[13px] text-muted transition-colors hover:text-ink"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-[10px] bg-accent px-4 text-[13px] font-medium text-accentOn transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Menyimpan..." : editing ? "Simpan perubahan" : "Buat anggota"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
