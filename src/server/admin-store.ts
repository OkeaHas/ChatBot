import { randomBytes } from "node:crypto";
import { hashPassword } from "./crypto";
import { exec, one, rows } from "./db";
import type { AdminStats, AdminUser, UserRole, UserStatus } from "@/lib/admin-types";

export type { AdminStats, AdminUser, UserRole, UserStatus };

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
         (SELECT COALESCE(SUM(g.prompt_tokens + g.completion_tokens), 0)
            FROM usage_logs g
           WHERE g.user_id = u.id AND DATE(g.created_at) = CURDATE()) AS terpakai_harian,
         (SELECT COALESCE(SUM(g.prompt_tokens + g.completion_tokens), 0)
            FROM usage_logs g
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
       JOIN (SELECT user_id, SUM(prompt_tokens + completion_tokens) AS total_tokens
               FROM usage_logs
              WHERE DATE(created_at) = CURDATE()
              GROUP BY user_id) g ON g.user_id = u.id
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
  const kuotaHarian = input.kuotaHarian === undefined ? 200_000 : normalizeKuota(input.kuotaHarian);
  const kuotaBulanan =
    input.kuotaBulanan === undefined ? 3_000_000 : normalizeKuota(input.kuotaBulanan);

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
