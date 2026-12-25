import { exec, rows } from "./db";
import type { AppSettings } from "@/lib/admin-types";

export type { AppSettings };

export const DEFAULT_SETTINGS: AppSettings = {
  defaultKuotaHarian: 200_000,
  defaultKuotaBulanan: 3_000_000,
  batasLampiran: 8,
  batasPesanMenit: 20,
  pengumuman: "",
  maintenance: false,
  domainDaftar: "ac.id",
};

const KEY_MAP: Record<keyof AppSettings, string> = {
  defaultKuotaHarian: "default_kuota_harian",
  defaultKuotaBulanan: "default_kuota_bulanan",
  batasLampiran: "batas_lampiran",
  batasPesanMenit: "batas_pesan_menit",
  pengumuman: "pengumuman",
  maintenance: "maintenance",
  domainDaftar: "domain_daftar",
};

const MAX_KUOTA = 1_000_000_000;

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

export function normalizeSettings(input: Partial<Record<keyof AppSettings, unknown>>, base: AppSettings): AppSettings {
  const out: AppSettings = { ...base };
  if (input.defaultKuotaHarian !== undefined) {
    out.defaultKuotaHarian = clampInt(input.defaultKuotaHarian, 0, MAX_KUOTA, base.defaultKuotaHarian);
  }
  if (input.defaultKuotaBulanan !== undefined) {
    out.defaultKuotaBulanan = clampInt(input.defaultKuotaBulanan, 0, MAX_KUOTA, base.defaultKuotaBulanan);
  }
  if (input.batasLampiran !== undefined) {
    out.batasLampiran = clampInt(input.batasLampiran, 0, 20, base.batasLampiran);
  }
  if (input.batasPesanMenit !== undefined) {
    out.batasPesanMenit = clampInt(input.batasPesanMenit, 0, 600, base.batasPesanMenit);
  }
  if (input.pengumuman !== undefined) {
    out.pengumuman = String(input.pengumuman ?? "").replace(/\r\n/g, "\n").trim().slice(0, 500);
  }
  if (input.maintenance !== undefined) {
    out.maintenance = Boolean(input.maintenance);
  }
  if (input.domainDaftar !== undefined) {
    out.domainDaftar = normalizeDomains(input.domainDaftar);
  }
  return out;
}

// "ac.id, gmail.com" -> "ac.id, gmail.com". Kosong = semua domain boleh daftar.
export function normalizeDomains(value: unknown): string {
  const parts = String(value ?? "")
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((d) => d.trim().replace(/^[@*.]+/, "").replace(/\.+$/, ""))
    .filter((d) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d));
  const unique = [...new Set(parts)];
  return unique.join(", ").slice(0, 500);
}

// Domain email dianggap cocok kalau sama persis atau subdomain (mis. "ac.id" cocok untuk "kampus.ac.id").
export function domainAllowed(email: string, domainList: string): boolean {
  const domains = normalizeDomains(domainList)
    .split(",")
    .map((d) => d.trim())
    .filter(Boolean);
  if (domains.length === 0) return true;
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  if (!domain) return false;
  return domains.some((d) => domain === d || domain.endsWith(`.${d}`));
}

function parseSettings(map: Map<string, string>): AppSettings {
  return normalizeSettings(
    {
      defaultKuotaHarian: map.get(KEY_MAP.defaultKuotaHarian),
      defaultKuotaBulanan: map.get(KEY_MAP.defaultKuotaBulanan),
      batasLampiran: map.get(KEY_MAP.batasLampiran),
      batasPesanMenit: map.get(KEY_MAP.batasPesanMenit),
      pengumuman: map.get(KEY_MAP.pengumuman),
      maintenance: map.get(KEY_MAP.maintenance) === "1",
      domainDaftar: map.get(KEY_MAP.domainDaftar),
    },
    DEFAULT_SETTINGS,
  );
}

export async function getSettings(): Promise<AppSettings> {
  try {
    const list = await rows<{ k: string; v: string | null }>(`SELECT k, v FROM settings`);
    const map = new Map<string, string>();
    for (const r of list) if (r.v !== null) map.set(r.k, r.v);
    return parseSettings(map);
  } catch {
    // Settings tidak boleh mematikan chat kalau tabelnya bermasalah.
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(patch: Partial<Record<keyof AppSettings, unknown>>): Promise<AppSettings> {
  const current = await getSettings();
  const next = normalizeSettings(patch, current);
  const entries: [string, string][] = [
    [KEY_MAP.defaultKuotaHarian, String(next.defaultKuotaHarian)],
    [KEY_MAP.defaultKuotaBulanan, String(next.defaultKuotaBulanan)],
    [KEY_MAP.batasLampiran, String(next.batasLampiran)],
    [KEY_MAP.batasPesanMenit, String(next.batasPesanMenit)],
    [KEY_MAP.pengumuman, next.pengumuman],
    [KEY_MAP.maintenance, next.maintenance ? "1" : "0"],
    [KEY_MAP.domainDaftar, next.domainDaftar],
  ];
  for (const [k, v] of entries) {
    await exec(
      `INSERT INTO settings (k, v, updated_at) VALUES (?, ?, NOW())
       ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = NOW()`,
      [k, v],
    );
  }
  return next;
}
