import { exec, one, rows } from "./db";

export interface ProjectRow {
  id: number;
  nama: string;
  deskripsi: string;
  instruksi: string;
  chatCount: number;
  createdAt: string;
  updatedAt: string;
}

function parseTime(value: string | null): string {
  return value ?? "";
}

export async function listProjects(userId: number): Promise<ProjectRow[]> {
  const list = await rows<{
    id: number;
    nama: string;
    deskripsi: string | null;
    instruksi: string | null;
    created_at: string;
    updated_at: string;
    chat_count: number;
  }>(
    `SELECT p.id, p.nama, p.deskripsi, p.instruksi, p.created_at, p.updated_at,
            (SELECT COUNT(*) FROM conversations c WHERE c.project_id = p.id AND c.user_id = p.user_id) AS chat_count
     FROM projects p
     WHERE p.user_id = ?
     ORDER BY p.updated_at DESC
     LIMIT 200`,
    [userId],
  );
  return list.map((r) => ({
    id: Number(r.id),
    nama: String(r.nama),
    deskripsi: r.deskripsi ?? "",
    instruksi: r.instruksi ?? "",
    chatCount: Number(r.chat_count ?? 0),
    createdAt: parseTime(r.created_at),
    updatedAt: parseTime(r.updated_at),
  }));
}

export async function getProject(userId: number, id: number): Promise<ProjectRow | null> {
  const r = await one<{
    id: number;
    nama: string;
    deskripsi: string | null;
    instruksi: string | null;
    created_at: string;
    updated_at: string;
    chat_count: number;
  }>(
    `SELECT p.id, p.nama, p.deskripsi, p.instruksi, p.created_at, p.updated_at,
            (SELECT COUNT(*) FROM conversations c WHERE c.project_id = p.id AND c.user_id = p.user_id) AS chat_count
     FROM projects p WHERE p.user_id = ? AND p.id = ? LIMIT 1`,
    [userId, id],
  );
  if (!r) return null;
  return {
    id: Number(r.id),
    nama: String(r.nama),
    deskripsi: r.deskripsi ?? "",
    instruksi: r.instruksi ?? "",
    chatCount: Number(r.chat_count ?? 0),
    createdAt: parseTime(r.created_at),
    updatedAt: parseTime(r.updated_at),
  };
}

export async function createProject(
  userId: number,
  data: { nama: string; deskripsi?: string; instruksi?: string },
): Promise<number> {
  const res = await exec(
    `INSERT INTO projects (user_id, nama, deskripsi, instruksi, created_at, updated_at)
     VALUES (?, ?, ?, ?, NOW(), NOW())`,
    [
      userId,
      data.nama.trim().slice(0, 160) || "Proyek baru",
      (data.deskripsi ?? "").slice(0, 2000),
      (data.instruksi ?? "").slice(0, 20000),
    ],
  );
  return res.insertId;
}

export async function updateProject(
  userId: number,
  id: number,
  patch: { nama?: string; deskripsi?: string; instruksi?: string },
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.nama !== undefined) {
    sets.push("nama = ?");
    params.push(patch.nama.trim().slice(0, 160) || "Proyek baru");
  }
  if (patch.deskripsi !== undefined) {
    sets.push("deskripsi = ?");
    params.push(patch.deskripsi.slice(0, 2000));
  }
  if (patch.instruksi !== undefined) {
    sets.push("instruksi = ?");
    params.push(patch.instruksi.slice(0, 20000));
  }
  if (sets.length === 0) return false;
  sets.push("updated_at = NOW()");
  const res = await exec(`UPDATE projects SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, [
    ...params,
    id,
    userId,
  ]);
  return res.affectedRows > 0;
}

export async function deleteProject(userId: number, id: number): Promise<boolean> {
  const exists = await one<{ id: number }>(`SELECT id FROM projects WHERE id = ? AND user_id = ? LIMIT 1`, [
    id,
    userId,
  ]);
  if (!exists) return false;
  // Percakapan tidak ikut dihapus — hanya dilepas dari proyek.
  await exec(`UPDATE conversations SET project_id = NULL WHERE project_id = ? AND user_id = ?`, [id, userId]);
  await exec(`DELETE FROM projects WHERE id = ? AND user_id = ?`, [id, userId]);
  return true;
}
