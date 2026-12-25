"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { apiJson } from "@/lib/api";
import type {
  AdminLogRow,
  AdminUser,
  UsageByModel,
  UsageDaily,
  UsageLogRow,
  UsageSummary,
} from "@/lib/admin-types";

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fmtWaktu(s: string | null): string {
  if (!s) return "—";
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : s;
}

function fmtTanggal(s: string): string {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}` : s;
}

const AKSI_LABEL: Record<string, string> = {
  "user.create": "Tambah anggota",
  "user.update": "Ubah anggota",
  "user.password_reset": "Reset password",
  "user.sessions_revoke": "Cabut sesi",
  "user.approve": "Setujui anggota",
  "user.reject": "Tolak anggota",
  "whitelist.add": "Tambah whitelist",
  "whitelist.remove": "Hapus whitelist",
  "model.update": "Ubah model",
  "model.sync": "Sync model",
  "settings.update": "Ubah pengaturan",
};

interface UsageResponse {
  logs: UsageLogRow[];
  ringkasan: UsageSummary;
  harian: UsageDaily[];
  perModel: UsageByModel[];
  models: string[];
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[16px] border border-line bg-surface p-4">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="mt-1 font-mono text-[22px] font-medium leading-none text-ink">{value}</p>
      {sub && <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{sub}</p>}
    </div>
  );
}

export default function UsagePanel() {
  const today = useMemo(() => new Date(), []);
  const [from, setFrom] = useState(() => isoDate(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(() => isoDate(today));
  const [userId, setUserId] = useState("");
  const [model, setModel] = useState("");
  const [status, setStatus] = useState("");

  const [data, setData] = useState<UsageResponse | null>(null);
  const [adminLogs, setAdminLogs] = useState<AdminLogRow[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (userId) p.set("userId", userId);
    if (model) p.set("model", model);
    if (status) p.set("status", status);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    return p;
  }, [userId, model, status, from, to]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setError(null);
      try {
        const qs = params.toString();
        const [usage, logsRes, usersRes] = await Promise.all([
          apiJson<UsageResponse>(`/api/admin/usage${qs ? `?${qs}` : ""}`),
          apiJson<{ logs: AdminLogRow[] }>("/api/admin/logs?limit=100"),
          apiJson<{ users: AdminUser[] }>("/api/admin/users").catch(() => ({ users: [] })),
        ]);
        if (cancelled) return;
        setData(usage);
        setAdminLogs(logsRes.logs);
        setUsers(usersRes.users);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Gagal memuat pemakaian.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [params, reloadKey]);

  const refresh = useCallback(() => setReloadKey((k) => k + 1), []);
  const csvUrl = `/api/admin/usage?format=csv${params.toString() ? `&${params.toString()}` : ""}`;

  const maxTokenHarian = useMemo(() => {
    if (!data) return 0;
    return data.harian.reduce((max, d) => Math.max(max, d.token), 0);
  }, [data]);

  const totalModelToken = useMemo(() => {
    if (!data) return 0;
    return data.perModel.reduce((sum, m) => sum + m.token, 0);
  }, [data]);

  const inputClass =
    "h-10 w-full rounded-[10px] border border-line bg-bg px-2.5 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none";

  return (
    <div>
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-[12px] border border-line bg-surface px-3 py-2 text-[12.5px] leading-relaxed text-ink"
        >
          {error}
        </p>
      )}

      <section className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Permintaan"
          value={fmt(data?.ringkasan.request ?? 0)}
          sub={data ? `Error: ${fmt(data.ringkasan.errors)}` : undefined}
        />
        <StatCard
          label="Total token"
          value={fmt(data?.ringkasan.token ?? 0)}
          sub={
            data
              ? `Masuk: ${fmt(data.ringkasan.promptToken)} · Keluar: ${fmt(data.ringkasan.completionToken)}`
              : undefined
          }
        />
        <StatCard
          label="Rata-rata waktu jawab"
          value={`${fmt(data?.ringkasan.avgMs ?? 0)} ms`}
          sub="Dari semua permintaan pada filter ini"
        />
        <StatCard
          label="Error"
          value={fmt(data?.ringkasan.errors ?? 0)}
          sub={
            data && data.ringkasan.request > 0
              ? `Rasio ${((data.ringkasan.errors / data.ringkasan.request) * 100).toFixed(1)}%`
              : undefined
          }
        />
      </section>

      <section className="mt-5 rounded-[16px] border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <h2 className="mr-auto text-[15px] font-semibold tracking-tight text-ink">Pemakaian</h2>
          <label className="flex items-center gap-1.5 text-[12px] text-muted">
            Dari
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className={`${inputClass} w-[148px]`}
            />
          </label>
          <label className="flex items-center gap-1.5 text-[12px] text-muted">
            Sampai
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className={`${inputClass} w-[148px]`}
            />
          </label>
          <select
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            aria-label="Filter anggota"
            className={`${inputClass} w-[180px]`}
          >
            <option value="">Semua anggota</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nama || u.email}
              </option>
            ))}
          </select>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            aria-label="Filter model"
            className={`${inputClass} w-[200px]`}
          >
            <option value="">Semua model</option>
            {(data?.models ?? []).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter status"
            className={`${inputClass} w-[130px]`}
          >
            <option value="">Semua status</option>
            <option value="ok">ok</option>
            <option value="stopped">stopped</option>
            <option value="error">error</option>
          </select>
          <a
            href={csvUrl}
            className="inline-flex h-10 items-center rounded-[10px] border border-line bg-surface px-3 text-[13px] text-ink transition-colors hover:border-ink/25"
          >
            Unduh CSV
          </a>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            aria-label="Muat ulang pemakaian"
            title="Muat ulang"
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-line bg-surface text-muted transition-colors hover:border-ink/25 hover:text-ink disabled:opacity-50"
          >
            <RefreshCw size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-[11.5px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2.5 font-medium">Waktu</th>
                <th className="px-3 py-2.5 font-medium">Anggota</th>
                <th className="px-3 py-2.5 font-medium">Model</th>
                <th className="px-3 py-2.5 font-medium">Token</th>
                <th className="px-3 py-2.5 font-medium">Waktu jawab</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-[13px] text-muted">
                    Memuat pemakaian...
                  </td>
                </tr>
              )}
              {data && data.logs.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-[13px] text-muted">
                    Tidak ada pemakaian pada filter ini.
                  </td>
                </tr>
              )}
              {data?.logs.map((l) => (
                <tr key={l.id} className="border-b border-line/70 last:border-b-0 hover:bg-surface2/60">
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[12px] text-muted">
                    {fmtWaktu(l.createdAt)}
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="text-[13px] text-ink">{l.userName || "—"}</p>
                    <p className="break-all text-[11.5px] text-muted">{l.userEmail}</p>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px] text-ink">{l.model || "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[12px] text-ink">
                    {fmt(l.totalTokens)}
                    <span className="ml-1.5 text-[11px] text-muted">
                      ({fmt(l.promptTokens)} + {fmt(l.completionTokens)})
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[12px] text-muted">
                    {fmt(l.ms)} ms
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11.5px] ${
                        l.status === "ok"
                          ? "border-accent/40 bg-accent/10 text-accent"
                          : l.status === "error"
                            ? "border-line bg-surface2 text-ink"
                            : "border-line bg-surface2 text-muted"
                      }`}
                    >
                      {l.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && data.logs.length >= 200 && (
          <p className="border-t border-line px-3 py-2 text-[11.5px] text-muted">
            Menampilkan 200 log terbaru. Pakai filter atau Unduh CSV untuk data lengkap.
          </p>
        )}
      </section>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className="rounded-[16px] border border-line bg-surface p-4">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">Token per hari</h2>
          {(!data || data.harian.length === 0) && (
            <p className="mt-3 text-[12.5px] text-muted">Belum ada data.</p>
          )}
          {data && data.harian.length > 0 && (
            <ul className="mt-3 space-y-2">
              {data.harian.map((d) => {
                const pct = maxTokenHarian > 0 ? Math.max(2, Math.round((d.token / maxTokenHarian) * 100)) : 0;
                return (
                  <li key={d.tanggal} className="flex items-center gap-2">
                    <span className="w-[52px] shrink-0 font-mono text-[12px] text-muted">
                      {fmtTanggal(d.tanggal)}
                    </span>
                    <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface2">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="w-[110px] shrink-0 text-right font-mono text-[12px] text-ink">
                      {fmt(d.token)}
                      <span className="ml-1 text-[11px] text-muted">· {fmt(d.request)}x</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-[16px] border border-line bg-surface p-4">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">Token per model</h2>
          {(!data || data.perModel.length === 0) && (
            <p className="mt-3 text-[12.5px] text-muted">Belum ada data.</p>
          )}
          {data && data.perModel.length > 0 && (
            <ul className="mt-3 space-y-2">
              {data.perModel.map((m) => {
                const share = totalModelToken > 0 ? Math.round((m.token / totalModelToken) * 100) : 0;
                return (
                  <li key={m.model} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink" title={m.model}>
                      {m.model || "—"}
                    </span>
                    <span className="w-[130px] shrink-0 text-right font-mono text-[12px] text-ink">
                      {fmt(m.token)}
                      <span className="ml-1 text-[11px] text-muted">
                        · {fmt(m.request)}x · {share}%
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="mt-5 rounded-[16px] border border-line bg-surface">
        <div className="border-b border-line p-3">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">Aktivitas admin</h2>
        </div>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-[11.5px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2.5 font-medium">Waktu</th>
                <th className="px-3 py-2.5 font-medium">Admin</th>
                <th className="px-3 py-2.5 font-medium">Aksi</th>
                <th className="px-3 py-2.5 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {adminLogs.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-[13px] text-muted">
                    Belum ada aktivitas admin tercatat.
                  </td>
                </tr>
              )}
              {adminLogs.map((l) => (
                <tr key={l.id} className="border-b border-line/70 last:border-b-0 hover:bg-surface2/60">
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[12px] text-muted">
                    {fmtWaktu(l.createdAt)}
                  </td>
                  <td className="break-all px-3 py-2.5 text-[12.5px] text-ink">{l.adminEmail}</td>
                  <td className="px-3 py-2.5">
                    <span className="rounded-full border border-line bg-surface2 px-2 py-0.5 text-[11.5px] text-ink">
                      {AKSI_LABEL[l.aksi] ?? l.aksi}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-[12px] text-muted">
                    {l.detail || (l.targetId ? `#${l.targetId}` : "—")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
