"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import type { AppSettings } from "@/lib/admin-types";

interface FormState {
  defaultKuotaHarian: string;
  defaultKuotaBulanan: string;
  batasLampiran: string;
  batasPesanMenit: string;
  pengumuman: string;
  maintenance: boolean;
  domainDaftar: string;
}

function toForm(s: AppSettings): FormState {
  return {
    defaultKuotaHarian: String(s.defaultKuotaHarian),
    defaultKuotaBulanan: String(s.defaultKuotaBulanan),
    batasLampiran: String(s.batasLampiran),
    batasPesanMenit: String(s.batasPesanMenit),
    pengumuman: s.pengumuman,
    maintenance: s.maintenance,
    domainDaftar: s.domainDaftar,
  };
}

export default function SettingsPanel() {
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await apiJson<{ settings: AppSettings }>("/api/admin/settings");
        if (cancelled) return;
        setForm(toForm(res.settings));
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Gagal memuat pengaturan.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiJson<{ settings: AppSettings }>("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({
          defaultKuotaHarian: Number(form.defaultKuotaHarian || 0),
          defaultKuotaBulanan: Number(form.defaultKuotaBulanan || 0),
          batasLampiran: Number(form.batasLampiran || 0),
          batasPesanMenit: Number(form.batasPesanMenit || 0),
          pengumuman: form.pengumuman,
          maintenance: form.maintenance,
          domainDaftar: form.domainDaftar,
        }),
      });
      setForm(toForm(res.settings));
      setNotice("Pengaturan disimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pengaturan.");
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "mt-1 h-10 w-full rounded-[10px] border border-line bg-bg px-2.5 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none";
  const labelClass = "block text-[12.5px] font-medium text-ink";

  if (loading || !form) {
    return (
      <p className="mt-6 text-[13px] text-muted">{error ?? "Memuat pengaturan..."}</p>
    );
  }

  return (
    <form onSubmit={submit} className="mt-4 max-w-2xl rounded-[16px] border border-line bg-surface p-4">
      <h2 className="text-[15px] font-semibold tracking-tight text-ink">Pengaturan</h2>
      <p className="mt-0.5 text-[12px] text-muted">
        Berlaku untuk semua anggota. Kuota 0 = tanpa batas.
      </p>

      <div className="mt-4">
        <label className={labelClass} htmlFor="set-domain">
          Domain email yang boleh mendaftar
        </label>
        <input
          id="set-domain"
          value={form.domainDaftar}
          onChange={(e) => setForm({ ...form, domainDaftar: e.target.value })}
          placeholder="ac.id, gmail.com"
          className={`${inputClass} font-mono`}
        />
        <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
          Pisahkan dengan koma. Subdomain ikut cocok (ac.id mencakup kampus.ac.id). Kosongkan =
          semua domain boleh mendaftar. Email di whitelist selalu bisa mendaftar.
        </p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="set-kh">
            Default kuota harian anggota baru
          </label>
          <input
            id="set-kh"
            type="number"
            min={0}
            step={1000}
            value={form.defaultKuotaHarian}
            onChange={(e) => setForm({ ...form, defaultKuotaHarian: e.target.value })}
            className={`${inputClass} font-mono`}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="set-kb">
            Default kuota bulanan anggota baru
          </label>
          <input
            id="set-kb"
            type="number"
            min={0}
            step={1000}
            value={form.defaultKuotaBulanan}
            onChange={(e) => setForm({ ...form, defaultKuotaBulanan: e.target.value })}
            className={`${inputClass} font-mono`}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="set-lampiran">
            Batas lampiran per pesan (0–20)
          </label>
          <input
            id="set-lampiran"
            type="number"
            min={0}
            max={20}
            value={form.batasLampiran}
            onChange={(e) => setForm({ ...form, batasLampiran: e.target.value })}
            className={`${inputClass} font-mono`}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="set-rpm">
            Batas pesan per menit per anggota (0 = tanpa batas)
          </label>
          <input
            id="set-rpm"
            type="number"
            min={0}
            max={600}
            value={form.batasPesanMenit}
            onChange={(e) => setForm({ ...form, batasPesanMenit: e.target.value })}
            className={`${inputClass} font-mono`}
          />
        </div>
      </div>

      <div className="mt-3">
        <label className={labelClass} htmlFor="set-pengumuman">
          Pengumuman (tampil sebagai banner di chat, kosongkan untuk mematikan)
        </label>
        <textarea
          id="set-pengumuman"
          rows={3}
          maxLength={500}
          value={form.pengumuman}
          onChange={(e) => setForm({ ...form, pengumuman: e.target.value })}
          placeholder="Contoh: Malam ini gateway AI maintenance 22.00–23.00."
          className="scroll-thin mt-1 w-full resize-y rounded-[10px] border border-line bg-bg px-2.5 py-2 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <p className="mt-1 text-right font-mono text-[11px] text-muted">{form.pengumuman.length}/500</p>
      </div>

      <label className="mt-1 flex items-start gap-2.5">
        <input
          type="checkbox"
          checked={form.maintenance}
          onChange={(e) => setForm({ ...form, maintenance: e.target.checked })}
          className="mt-0.5 h-4 w-4 accent-accent"
        />
        <span>
          <span className="block text-[12.5px] font-medium text-ink">Mode maintenance</span>
          <span className="block text-[11.5px] leading-relaxed text-muted">
            Nonaktifkan pengiriman pesan ke AI (permintaan ditolak 503). Riwayat dan login tetap jalan.
          </span>
        </span>
      </label>

      {error && (
        <p role="alert" className="mt-3 text-[12.5px] leading-relaxed text-ink">
          {error}
        </p>
      )}
      {notice && <p className="mt-3 text-[12.5px] leading-relaxed text-muted">{notice}</p>}

      <div className="mt-5 flex justify-end">
        <button
          type="submit"
          disabled={busy}
          className="h-10 rounded-[10px] bg-accent px-4 text-[13px] font-medium text-accentOn transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Menyimpan..." : "Simpan pengaturan"}
        </button>
      </div>
    </form>
  );
}
