import { randomBytes } from "node:crypto";
import { hashPassword } from "./crypto";
import { exec, one, rows } from "./db";
import { getSettings } from "./settings";
import type {
  AdminLogRow,
  AdminStats,
  AdminUser,
  UsageByModel,
  UsageDaily,
  UsageLogRow,
  UsageSummary,
  UserRole,
  UserStatus,
  WhitelistRow,
} from "@/lib/admin-types";

export type { AdminLogRow, AdminStats, AdminUser, UserRole, UserStatus, WhitelistRow };

export class AdminError extends Error {}

const MAX_KUOTA = 1_000_000_000;

interface UserRow {
  id: number;
  email: string;
  nama: string;
  role: UserRole;
  status: UserStatus;
  kuota_harian: number;
  kuota_bulanan: number;
  last_login: string | null;
  created_at: string;
  terpakai_harian: string | number;
  terpakai_bulanan: string | number;
  sesi_aktif: string | number;
}

const USER_SELECT = `
  SELECT u.id, u.email, u.nama, u.role, u.status, u.kuota_harian, u.kuota_bulanan,
         u.last_login, u.created_at,
         (SELECT COALESCE(SUM((g.prompt_tokens + g.completion_tokens) * COALESCE(m.biaya_bobot, 1)), 0)
            FROM usage_logs g LEFT JOIN models m ON m.id = g.model
           WHERE g.user_id = u.id AND DATE(g.created_at) = CURDATE()) AS terpakai_harian,
         (SELECT COALESCE(SUM((g.prompt_tokens + g.completion_tokens) * COALESCE(m.biaya_bobot, 1)), 0)
            FROM usage_logs g LEFT JOIN models m ON m.id = g.model
           WHERE g.user_id = u.id AND g.created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS terpakai_bulanan,
         (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > NOW()) AS sesi_aktif
    FROM users u
`;

function toUser(r: UserRow): AdminUser {
  return {
    id: String(r.id),
    email: r.email,
    nama: r.nama,
    role: r.role,
    status: r.status,
    kuotaHarian: Number(r.kuota_harian),
    kuotaBulanan: Number(r.kuota_bulanan),
    terpakaiHarian: Number(r.terpakai_harian ?? 0),
    terpakaiBulanan: Number(r.terpakai_bulanan ?? 0),
    sesiAktif: Number(r.sesi_aktif ?? 0),
    lastLogin: r.last_login,
    createdAt: r.created_at,
  };
}

function normalizeRole(value: unknown): UserRole | null {
  return value === "admin" || value === "member" ? value : null;
}

function normalizeStatus(value: unknown): UserStatus | null {
  return value === "pending" || value === "aktif" || value === "blokir" ? value : null;
}

function normalizeKuota(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new AdminError("Kuota harus angka 0 atau lebih.");
  if (n > MAX_KUOTA) throw new AdminError("Kuota terlalu besar.");
  return Math.floor(n);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

function randomPassword(length = 12): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export async function getAdminUser(id: number): Promise<AdminUser | null> {
  const row = await one<UserRow>(`${USER_SELECT} WHERE u.id = ? LIMIT 1`, [id]);
  return row ? toUser(row) : null;
}

export async function listUsers(filter: {
  q?: string;
  status?: string;
  role?: string;
}): Promise<AdminUser[]> {
  const where: string[] = [];
  const params: unknown[] = [];

  const q = (filter.q ?? "").trim().slice(0, 120);
  if (q) {
    where.push("(u.email LIKE ? OR u.nama LIKE ?)");
    const like = `%${escapeLike(q)}%`;
    params.push(like, like);
  }
  const status = normalizeStatus(filter.status);
  if (status) {
    where.push("u.status = ?");
    params.push(status);
  }
  const role = normalizeRole(filter.role);
  if (role) {
    where.push("u.role = ?");
    params.push(role);
  }

  const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const list = await rows<UserRow>(
    `${USER_SELECT} ${clause} ORDER BY u.created_at DESC, u.id DESC LIMIT 500`,
    params,
  );
  return list.map(toUser);
}

export async function getStats(): Promise<AdminStats> {
  const counts = await one<{
    total: string | number;
    aktif: string | number | null;
    pending: string | number | null;
    blokir: string | number | null;
  }>(
    `SELECT COUNT(*) AS total,
            SUM(status = 'aktif') AS aktif,
            SUM(status = 'pending') AS pending,
            SUM(status = 'blokir') AS blokir
       FROM users`,
  );
  const usage = await one<{ hariini: string; pekan: string; bulan: string }>(
    `SELECT COALESCE(SUM(CASE WHEN DATE(created_at) = CURDATE()
                              THEN prompt_tokens + completion_tokens END), 0) AS hariini,
            COALESCE(SUM(CASE WHEN created_at >= CURDATE() - INTERVAL 6 DAY
                              THEN prompt_tokens + completion_tokens END), 0) AS pekan,
            COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS bulan
       FROM usage_logs
      WHERE created_at >= CURDATE() - INTERVAL 29 DAY`,
  );
  const convs = await one<{ total: string | number }>(`SELECT COUNT(*) AS total FROM conversations`);
  const activeToday = await one<{ n: string | number }>(
    `SELECT COUNT(DISTINCT user_id) AS n FROM usage_logs WHERE DATE(created_at) = CURDATE()`,
  );
  const near = await one<{ n: string | number }>(
    `SELECT COUNT(*) AS n
       FROM users u
       JOIN (SELECT g.user_id, SUM((g.prompt_tokens + g.completion_tokens) * COALESCE(m.biaya_bobot, 1)) AS total_tokens
               FROM usage_logs g LEFT JOIN models m ON m.id = g.model
              WHERE DATE(g.created_at) = CURDATE()
              GROUP BY g.user_id) g ON g.user_id = u.id
      WHERE u.status = 'aktif' AND u.kuota_harian > 0 AND g.total_tokens >= u.kuota_harian * 0.8`,
  );

  return {
    total: Number(counts?.total ?? 0),
    aktif: Number(counts?.aktif ?? 0),
    pending: Number(counts?.pending ?? 0),
    blokir: Number(counts?.blokir ?? 0),
    aktifHariIni: Number(activeToday?.n ?? 0),
    tokenHariIni: Number(usage?.hariini ?? 0),
    token7Hari: Number(usage?.pekan ?? 0),
    token30Hari: Number(usage?.bulan ?? 0),
    percakapan: Number(convs?.total ?? 0),
    mendekatiKuota: Number(near?.n ?? 0),
  };
}

export interface CreateUserInput {
  email?: unknown;
  nama?: unknown;
  role?: unknown;
  status?: unknown;
  kuotaHarian?: unknown;
  kuotaBulanan?: unknown;
  password?: unknown;
}

export async function createUser(
  input: CreateUserInput,
): Promise<{ user: AdminUser; password: string }> {
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) {
    throw new AdminError("Email tidak valid.");
  }
  const nama = String(input.nama ?? "").trim().slice(0, 120);
  const role = normalizeRole(input.role) ?? "member";
  const status = normalizeStatus(input.status) ?? "aktif";
  const defaults =
    input.kuotaHarian === undefined || input.kuotaBulanan === undefined ? await getSettings() : null;
  const kuotaHarian =
    input.kuotaHarian === undefined
      ? defaults!.defaultKuotaHarian
      : normalizeKuota(input.kuotaHarian);
  const kuotaBulanan =
    input.kuotaBulanan === undefined
      ? defaults!.defaultKuotaBulanan
      : normalizeKuota(input.kuotaBulanan);

  const rawPassword = String(input.password ?? "").trim();
  if (rawPassword && rawPassword.length < 8) {
    throw new AdminError("Password minimal 8 karakter.");
  }
  const password = rawPassword || randomPassword();

  const exists = await one<{ id: number }>(`SELECT id FROM users WHERE email = ? LIMIT 1`, [email]);
  if (exists) throw new AdminError("Email sudah terdaftar.");

  const res = await exec(
    `INSERT INTO users (email, password_hash, nama, role, status, kuota_harian, kuota_bulanan)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [email, hashPassword(password), nama, role, status, kuotaHarian, kuotaBulanan],
  );
  // Akun yang dibuat admin sekaligus masuk whitelist: kalau nanti mendaftar ulang,
  // langsung aktif.
  try {
    await exec(`INSERT IGNORE INTO members_email (email, role, catatan) VALUES (?, ?, ?)`, [
      email,
      role,
      "Dibuat admin",
    ]);
  } catch {
    // whitelist gagal dicatat tidak boleh membatalkan pembuatan akun
  }
  const user = await getAdminUser(res.insertId);
  if (!user) throw new AdminError("Gagal membuat anggota.");
  return { user, password };
}

export interface UpdateUserInput {
  nama?: unknown;
  role?: unknown;
  status?: unknown;
  kuotaHarian?: unknown;
  kuotaBulanan?: unknown;
}

export async function updateUser(id: number, input: UpdateUserInput): Promise<AdminUser> {
  const sets: string[] = [];
  const params: unknown[] = [];
  let newStatus: UserStatus | null = null;

  if (input.nama !== undefined) {
    sets.push("nama = ?");
    params.push(String(input.nama).trim().slice(0, 120));
  }
  if (input.role !== undefined) {
    const role = normalizeRole(input.role);
    if (!role) throw new AdminError("Role tidak valid.");
    sets.push("role = ?");
    params.push(role);
  }
  if (input.status !== undefined) {
    const status = normalizeStatus(input.status);
    if (!status) throw new AdminError("Status tidak valid.");
    sets.push("status = ?");
    params.push(status);
    newStatus = status;
  }
  if (input.kuotaHarian !== undefined) {
    sets.push("kuota_harian = ?");
    params.push(normalizeKuota(input.kuotaHarian));
  }
  if (input.kuotaBulanan !== undefined) {
    sets.push("kuota_bulanan = ?");
    params.push(normalizeKuota(input.kuotaBulanan));
  }
  if (sets.length === 0) throw new AdminError("Tidak ada perubahan.");

  params.push(id);
  const res = await exec(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, params);
  if (res.affectedRows === 0) throw new AdminError("Anggota tidak ditemukan.");

  if (newStatus && newStatus !== "aktif") {
    await exec(`DELETE FROM sessions WHERE user_id = ?`, [id]);
  }

  const user = await getAdminUser(id);
  if (!user) throw new AdminError("Anggota tidak ditemukan.");
  return user;
}

export async function resetPassword(id: number): Promise<{ password: string }> {
  const password = randomPassword();
  const res = await exec(`UPDATE users SET password_hash = ? WHERE id = ?`, [
    hashPassword(password),
    id,
  ]);
  if (res.affectedRows === 0) throw new AdminError("Anggota tidak ditemukan.");
  await exec(`DELETE FROM sessions WHERE user_id = ?`, [id]);
  return { password };
}

export async function revokeSessions(id: number): Promise<number> {
  const exists = await one<{ id: number }>(`SELECT id FROM users WHERE id = ? LIMIT 1`, [id]);
  if (!exists) throw new AdminError("Anggota tidak ditemukan.");
  const res = await exec(`DELETE FROM sessions WHERE user_id = ?`, [id]);
  return res.affectedRows;
}

// ---------- log aktivitas admin ----------

export async function logAdmin(
  admin: { id: number; email: string },
  aksi: string,
  opts: { targetType?: string; targetId?: string | number | null; detail?: string } = {},
): Promise<void> {
  try {
    await exec(
      `INSERT INTO admin_logs (admin_id, admin_email, aksi, target_type, target_id, detail)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        admin.id,
        admin.email.slice(0, 190),
        aksi.slice(0, 64),
        (opts.targetType ?? "").slice(0, 32),
        opts.targetId === undefined || opts.targetId === null ? null : String(opts.targetId).slice(0, 64),
        (opts.detail ?? "").slice(0, 500),
      ],
    );
  } catch (err) {
    // Log tidak boleh menggagalkan aksi utama.
    console.warn("admin_logs gagal ditulis:", err instanceof Error ? err.message : err);
  }
}

export async function listAdminLogs(limit = 100): Promise<AdminLogRow[]> {
  const n = Math.max(1, Math.min(500, Math.floor(limit)));
  const list = await rows<{
    id: number;
    admin_email: string;
    aksi: string;
    target_type: string;
    target_id: string | null;
    detail: string;
    created_at: string;
  }>(
    `SELECT id, admin_email, aksi, target_type, target_id, detail, created_at
       FROM admin_logs ORDER BY id DESC LIMIT ?`,
    [n],
  );
  return list.map((r) => ({
    id: String(r.id),
    adminEmail: r.admin_email,
    aksi: r.aksi,
    targetType: r.target_type,
    targetId: r.target_id,
    detail: r.detail,
    createdAt: r.created_at,
  }));
}

// ---------- pemakaian (usage_logs) ----------

export interface UsageFilter {
  userId?: number | null;
  model?: string | null;
  from?: string | null;
  to?: string | null;
  status?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function usageWhere(filter: UsageFilter): { clause: string; params: unknown[] } {
  const where: string[] = [];
  const params: unknown[] = [];

  if (filter.userId && Number.isInteger(filter.userId) && filter.userId > 0) {
    where.push("g.user_id = ?");
    params.push(filter.userId);
  }
  const model = (filter.model ?? "").trim().slice(0, 128);
  if (model) {
    where.push("g.model = ?");
    params.push(model);
  }
  if (filter.status === "error" || filter.status === "ok" || filter.status === "stopped") {
    where.push("g.status = ?");
    params.push(filter.status);
  }
  if (filter.from && DATE_RE.test(filter.from)) {
    where.push("g.created_at >= ?");
    params.push(`${filter.from} 00:00:00`);
  }
  if (filter.to && DATE_RE.test(filter.to)) {
    where.push("g.created_at < DATE_ADD(?, INTERVAL 1 DAY)");
    params.push(`${filter.to} 00:00:00`);
  }

  return {
    clause: where.length > 0 ? `WHERE ${where.join(" AND ")}` : "",
    params,
  };
}

export async function listUsage(
  filter: UsageFilter,
  limit = 200,
): Promise<{ logs: UsageLogRow[]; ringkasan: UsageSummary; harian: UsageDaily[]; perModel: UsageByModel[]; models: string[] }> {
  const { clause, params } = usageWhere(filter);
  const n = Math.max(1, Math.min(5000, Math.floor(limit)));

  const fromJoin = `FROM usage_logs g JOIN users u ON u.id = g.user_id ${clause}`;

  const logRows = await rows<{
    id: number;
    user_id: number;
    email: string;
    nama: string;
    conversation_id: number | null;
    model: string | null;
    prompt_tokens: number;
    completion_tokens: number;
    ms: number;
    status: string;
    created_at: string;
  }>(
    `SELECT g.id, g.user_id, u.email, u.nama, g.conversation_id, g.model,
            g.prompt_tokens, g.completion_tokens, g.ms, g.status, g.created_at
       ${fromJoin}
      ORDER BY g.id DESC LIMIT ?`,
    [...params, n],
  );

  const sum = await one<{
    request: string | number;
    prompt_t: string | number;
    completion_t: string | number;
    avg_ms: string | number;
    errors: string | number;
  }>(
    `SELECT COUNT(*) AS request,
            COALESCE(SUM(g.prompt_tokens), 0) AS prompt_t,
            COALESCE(SUM(g.completion_tokens), 0) AS completion_t,
            COALESCE(ROUND(AVG(g.ms)), 0) AS avg_ms,
            COALESCE(SUM(CASE WHEN g.status = 'error' THEN 1 ELSE 0 END), 0) AS errors
       ${fromJoin}`,
    params,
  );

  const daily = await rows<{ tanggal: string; request: string | number; token: string | number; errors: string | number }>(
    `SELECT DATE(g.created_at) AS tanggal, COUNT(*) AS request,
            COALESCE(SUM(g.prompt_tokens + g.completion_tokens), 0) AS token,
            COALESCE(SUM(CASE WHEN g.status = 'error' THEN 1 ELSE 0 END), 0) AS errors
       ${fromJoin}
      GROUP BY DATE(g.created_at)
      ORDER BY tanggal ASC LIMIT 120`,
    params,
  );

  const byModel = await rows<{ model: string | null; request: string | number; token: string | number }>(
    `SELECT g.model AS model, COUNT(*) AS request,
            COALESCE(SUM(g.prompt_tokens + g.completion_tokens), 0) AS token
       ${fromJoin}
      GROUP BY g.model
      ORDER BY token DESC LIMIT 12`,
    params,
  );

  const modelList = await rows<{ model: string }>(
    `SELECT DISTINCT model FROM usage_logs WHERE model IS NOT NULL AND model <> '' ORDER BY model LIMIT 100`,
  );

  return {
    logs: logRows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      userEmail: r.email,
      userName: r.nama,
      conversationId: r.conversation_id === null ? null : String(r.conversation_id),
      model: r.model ?? "",
      promptTokens: Number(r.prompt_tokens),
      completionTokens: Number(r.completion_tokens),
      totalTokens: Number(r.prompt_tokens) + Number(r.completion_tokens),
      ms: Number(r.ms),
      status: r.status,
      createdAt: r.created_at,
    })),
    ringkasan: {
      request: Number(sum?.request ?? 0),
      token: Number(sum?.prompt_t ?? 0) + Number(sum?.completion_t ?? 0),
      promptToken: Number(sum?.prompt_t ?? 0),
      completionToken: Number(sum?.completion_t ?? 0),
      avgMs: Number(sum?.avg_ms ?? 0),
      errors: Number(sum?.errors ?? 0),
    },
    harian: daily.map((d) => ({
      tanggal: d.tanggal,
      request: Number(d.request),
      token: Number(d.token),
      errors: Number(d.errors),
    })),
    perModel: byModel.map((m) => ({
      model: m.model ?? "",
      request: Number(m.request),
      token: Number(m.token),
    })),
    models: modelList.map((m) => m.model),
  };
}

export function usageCsv(logs: UsageLogRow[]): string {
  const head = ["id", "waktu", "email", "nama", "model", "prompt_tokens", "completion_tokens", "total_tokens", "ms", "status"];
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [head.join(",")];
  for (const l of logs) {
    lines.push(
      [l.id, l.createdAt, l.userEmail, l.userName, l.model, l.promptTokens, l.completionTokens, l.totalTokens, l.ms, l.status]
        .map(esc)
        .join(","),
    );
  }
  return lines.join("\r\n");
}

// ---------- whitelist email (members_email) ----------

export async function listWhitelist(): Promise<WhitelistRow[]> {
  const list = await rows<{ email: string; role: UserRole; catatan: string | null; created_at: string }>(
    `SELECT email, role, catatan, created_at FROM members_email
      ORDER BY created_at DESC, email ASC LIMIT 500`,
  );
  return list.map((r) => ({
    email: r.email,
    role: r.role,
    catatan: r.catatan ?? "",
    createdAt: r.created_at,
  }));
}

export async function getWhitelistEntry(email: string): Promise<{ role: UserRole } | null> {
  const row = await one<{ role: UserRole }>(
    `SELECT role FROM members_email WHERE email = ? LIMIT 1`,
    [email.trim().toLowerCase()],
  );
  return row ? { role: row.role } : null;
}

export async function addWhitelist(input: {
  email?: unknown;
  role?: unknown;
  catatan?: unknown;
}): Promise<WhitelistRow> {
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) {
    throw new AdminError("Email tidak valid.");
  }
  const role = normalizeRole(input.role) ?? "member";
  const catatan = String(input.catatan ?? "").trim().slice(0, 255);
  await exec(
    `INSERT INTO members_email (email, role, catatan) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE role = VALUES(role), catatan = VALUES(catatan)`,
    [email, role, catatan],
  );
  const row = await one<{ email: string; role: UserRole; catatan: string | null; created_at: string }>(
    `SELECT email, role, catatan, created_at FROM members_email WHERE email = ? LIMIT 1`,
    [email],
  );
  if (!row) throw new AdminError("Gagal menambah whitelist.");
  return { email: row.email, role: row.role, catatan: row.catatan ?? "", createdAt: row.created_at };
}

export async function removeWhitelist(emailRaw: unknown): Promise<void> {
  const email = String(emailRaw ?? "").trim().toLowerCase();
  if (!email) throw new AdminError("Email wajib diisi.");
  const res = await exec(`DELETE FROM members_email WHERE email = ?`, [email]);
  if (res.affectedRows === 0) throw new AdminError("Email tidak ada di whitelist.");
}
