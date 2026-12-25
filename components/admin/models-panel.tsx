"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { apiJson } from "@/lib/api";
import type { AdminModel } from "@/lib/admin-types";

interface Draft {
  label: string;
  note: string;
  urutan: string;
  biayaBobot: string;
  aktif: boolean;
}

function toDraft(m: AdminModel): Draft {
  return {
    label: m.label,
    note: m.note,
    urutan: String(m.urutan),
    biayaBobot: String(m.biayaBobot),
    aktif: m.aktif,
  };
}

export default function ModelsPanel() {
  const [models, setModels] = useState<AdminModel[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiJson<{ models: AdminModel[] }>("/api/admin/models");
      setModels(res.models);
      setDrafts({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat model.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      try {
        const res = await apiJson<{ models: AdminModel[] }>("/api/admin/models");
        if (cancelled) return;
        setModels(res.models);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Gagal memuat model.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  function setDraft(id: string, patch: Partial<Draft>) {
    const model = models.find((m) => m.id === id);
    if (!model) return;
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] ?? toDraft(model)), ...patch } }));
  }

  async function save(m: AdminModel) {
    if (busy) return;
    const d = drafts[m.id] ?? toDraft(m);
    setBusy(m.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiJson<{ model: AdminModel }>("/api/admin/models", {
        method: "PATCH",
        body: JSON.stringify({
          id: m.id,
          label: d.label,
          note: d.note,
          urutan: Number(d.urutan || 0),
          biayaBobot: Number(d.biayaBobot || 0),
          aktif: d.aktif,
        }),
      });
      setModels((prev) => prev.map((x) => (x.id === res.model.id ? res.model : x)));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      });
      setNotice(`Model ${res.model.label} disimpan.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan model.");
    } finally {
      setBusy(null);
    }
  }

  async function sync() {
    if (busy) return;
    setBusy("__sync__");
    setError(null);
    setNotice(null);
    try {
      const res = await apiJson<{ gateway: number; ditambah: string[] }>("/api/admin/models/sync", {
        method: "POST",
      });
      setNotice(
        res.ditambah.length > 0
          ? `Sync selesai: ${res.gateway} model di gateway, ${res.ditambah.length} ditambahkan (${res.ditambah.join(", ")}).`
          : `Sync selesai: ${res.gateway} model di gateway, tidak ada yang baru.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal sinkron model.");
    } finally {
      setBusy(null);
    }
  }

  const inputClass =
    "h-9 w-full rounded-[8px] border border-line bg-bg px-2 text-[12.5px] text-ink placeholder:text-muted focus:border-accent focus:outline-none";

  return (
    <div>
      {error && (
        <p role="alert" className="mt-4 rounded-[12px] border border-line bg-surface px-3 py-2 text-[12.5px] leading-relaxed text-ink">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-4 rounded-[12px] border border-line bg-surface px-3 py-2 text-[12.5px] leading-relaxed text-ink">
          {notice}
        </p>
      )}

      <section className="mt-4 rounded-[16px] border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <h2 className="mr-auto text-[15px] font-semibold tracking-tight text-ink">Model</h2>
          <button
            type="button"
            onClick={sync}
            disabled={busy === "__sync__"}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 text-[13px] text-ink transition-colors hover:border-ink/25 disabled:opacity-50"
          >
            <RefreshCw size={14} aria-hidden="true" />
            {busy === "__sync__" ? "Sinkron..." : "Sync dari gateway"}
          </button>
        </div>

        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-[11.5px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2.5 font-medium">Model</th>
                <th className="px-3 py-2.5 font-medium">Aktif</th>
                <th className="px-3 py-2.5 font-medium">Urutan</th>
                <th className="px-3 py-2.5 font-medium">Label</th>
                <th className="px-3 py-2.5 font-medium">Bobot kuota</th>
                <th className="px-3 py-2.5 font-medium">Catatan</th>
                <th className="px-3 py-2.5 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading && models.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-[13px] text-muted">
                    Memuat model...
                  </td>
                </tr>
              )}
              {!loading && models.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-[13px] text-muted">
                    Belum ada model. Klik Sync dari gateway untuk mengambil daftar.
                  </td>
                </tr>
              )}
              {models.map((m) => {
                const d = drafts[m.id] ?? toDraft(m);
                const dirty = Boolean(drafts[m.id]);
                return (
                  <tr key={m.id} className="border-b border-line/70 align-top last:border-b-0 hover:bg-surface2/40">
                    <td className="px-3 py-3">
                      <p className="max-w-[240px] break-all font-mono text-[12px] text-ink">{m.id}</p>
                      <p className="mt-0.5 text-[11.5px] text-muted">{m.owner || "—"}</p>
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={d.aktif}
                        onChange={(e) => setDraft(m.id, { aktif: e.target.checked })}
                        aria-label={`Aktifkan ${m.id}`}
                        className="mt-1.5 h-4 w-4 accent-accent"
                      />
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        value={d.urutan}
                        onChange={(e) => setDraft(m.id, { urutan: e.target.value })}
                        aria-label={`Urutan ${m.id}`}
                        className={`${inputClass} w-[76px] font-mono`}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <input
                        value={d.label}
                        onChange={(e) => setDraft(m.id, { label: e.target.value })}
                        aria-label={`Label ${m.id}`}
                        maxLength={120}
                        className={`${inputClass} min-w-[150px]`}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.1}
                        value={d.biayaBobot}
                        onChange={(e) => setDraft(m.id, { biayaBobot: e.target.value })}
                        aria-label={`Bobot kuota ${m.id}`}
                        className={`${inputClass} w-[76px] font-mono`}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <input
                        value={d.note}
                        onChange={(e) => setDraft(m.id, { note: e.target.value })}
                        aria-label={`Catatan ${m.id}`}
                        maxLength={255}
                        className={`${inputClass} min-w-[180px]`}
                      />
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => save(m)}
                        disabled={busy !== null || !dirty}
                        className={`h-9 rounded-[8px] px-3 text-[12.5px] font-medium transition-opacity disabled:opacity-40 ${
                          dirty ? "bg-accent text-accentOn hover:opacity-90" : "border border-line text-muted"
                        }`}
                      >
                        {busy === m.id ? "..." : "Simpan"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <p className="mt-4 text-[11.5px] leading-relaxed text-muted">
        Model nonaktif tidak muncul di pilihan chat. Urutan kecil tampil lebih dulu. Bobot kuota 1 = token
        normal; 2 = token dihitung dua kali ke kuota anggota (default 1, rentang 0–10).
      </p>
    </div>
  );
}
