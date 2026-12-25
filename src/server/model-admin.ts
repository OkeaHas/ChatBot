import { exec, one, rows } from "./db";
import { aiConfigured, listGatewayModels } from "./router";
import type { AdminModel } from "@/lib/admin-types";

export class ModelAdminError extends Error {}

interface ModelRow {
  id: string;
  label: string;
  owner: string;
  context_window: number;
  max_output: number;
  vision: number;
  tools: number;
  reasoning: number;
  note: string;
  aktif: number;
  urutan: number;
  biaya_bobot: string | number | null;
}

const SELECT = `SELECT id, label, owner, context_window, max_output, vision, tools, reasoning,
                       note, aktif, urutan, COALESCE(biaya_bobot, 1) AS biaya_bobot
                  FROM models`;

function toModel(r: ModelRow): AdminModel {
  return {
    id: r.id,
    label: r.label,
    owner: r.owner,
    contextWindow: Number(r.context_window),
    maxOutput: Number(r.max_output),
    vision: Boolean(r.vision),
    tools: Boolean(r.tools),
    reasoning: Boolean(r.reasoning),
    note: r.note,
    aktif: Boolean(r.aktif),
    urutan: Number(r.urutan),
    biayaBobot: Number(r.biaya_bobot ?? 1),
  };
}

export async function listAdminModels(): Promise<AdminModel[]> {
  const list = await rows<ModelRow>(`${SELECT} ORDER BY urutan ASC, label ASC`);
  return list.map(toModel);
}

async function getModel(id: string): Promise<AdminModel> {
  const row = await one<ModelRow>(`${SELECT} WHERE id = ? LIMIT 1`, [id]);
  if (!row) throw new ModelAdminError("Model tidak ditemukan.");
  return toModel(row);
}

export interface UpdateModelInput {
  id?: unknown;
  label?: unknown;
  note?: unknown;
  aktif?: unknown;
  urutan?: unknown;
  biayaBobot?: unknown;
}

export async function updateModel(input: UpdateModelInput): Promise<AdminModel> {
  const id = String(input.id ?? "").trim().slice(0, 128);
  if (!id) throw new ModelAdminError("ID model wajib diisi.");

  const exists = await one<{ id: string }>(`SELECT id FROM models WHERE id = ? LIMIT 1`, [id]);
  if (!exists) throw new ModelAdminError("Model tidak ditemukan.");

  const sets: string[] = [];
  const params: unknown[] = [];

  if (input.label !== undefined) {
    const label = String(input.label).trim().slice(0, 120);
    if (!label) throw new ModelAdminError("Label tidak boleh kosong.");
    sets.push("label = ?");
    params.push(label);
  }
  if (input.note !== undefined) {
    sets.push("note = ?");
    params.push(String(input.note).trim().slice(0, 255));
  }
  if (input.aktif !== undefined) {
    sets.push("aktif = ?");
    params.push(input.aktif ? 1 : 0);
  }
  if (input.urutan !== undefined) {
    const urutan = Number(input.urutan);
    if (!Number.isFinite(urutan)) throw new ModelAdminError("Urutan harus angka.");
    sets.push("urutan = ?");
    params.push(Math.min(100_000, Math.max(-100_000, Math.round(urutan))));
  }
  if (input.biayaBobot !== undefined) {
    const bobot = Number(input.biayaBobot);
    if (!Number.isFinite(bobot) || bobot < 0 || bobot > 10) {
      throw new ModelAdminError("Bobot biaya harus 0–10.");
    }
    sets.push("biaya_bobot = ?");
    params.push(Math.round(bobot * 10) / 10);
  }

  if (sets.length === 0) throw new ModelAdminError("Tidak ada perubahan.");

  params.push(id);
  await exec(`UPDATE models SET ${sets.join(", ")} WHERE id = ?`, params);
  return getModel(id);
}

export async function syncGatewayModels(): Promise<{ gateway: number; ditambah: string[] }> {
  if (!aiConfigured()) {
    throw new ModelAdminError("Gateway AI belum dikonfigurasi (AI_BASE_URL / AI_API_KEY).");
  }
  const ids = await listGatewayModels(true);
  if (ids.length === 0) {
    throw new ModelAdminError("Gateway tidak mengembalikan daftar model. Cek koneksi ke /models.");
  }

  const existing = await rows<{ id: string }>(`SELECT id FROM models`);
  const known = new Set(existing.map((r) => r.id));
  const ditambah: string[] = [];

  for (const id of ids) {
    if (known.has(id)) continue;
    await exec(
      `INSERT INTO models (id, label, owner, context_window, max_output, vision, tools, reasoning, note, aktif, urutan)
       VALUES (?, ?, 'gateway DSC', 128000, 32768, 0, 0, ?, 'Disinkron dari gateway', 1, 100)
       ON DUPLICATE KEY UPDATE id = id`,
      [id, id, /deepseek|reason|think|r1|qwq/i.test(id) ? 1 : 0],
    );
    ditambah.push(id);
  }

  return { gateway: ids.length, ditambah };
}
