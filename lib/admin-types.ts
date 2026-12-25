export type UserRole = "admin" | "member";
export type UserStatus = "pending" | "aktif" | "blokir";

export interface AdminUser {
  id: string;
  email: string;
  nama: string;
  role: UserRole;
  status: UserStatus;
  kuotaHarian: number;
  kuotaBulanan: number;
  terpakaiHarian: number;
  terpakaiBulanan: number;
  sesiAktif: number;
  lastLogin: string | null;
  createdAt: string;
}

export interface AdminStats {
  total: number;
  aktif: number;
  pending: number;
  blokir: number;
  aktifHariIni: number;
  tokenHariIni: number;
  token7Hari: number;
  token30Hari: number;
  percakapan: number;
  mendekatiKuota: number;
}

export interface AdminCredential {
  email: string;
  password: string;
  label: string;
}

export interface UsageLogRow {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  conversationId: string | null;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  ms: number;
  status: string;
  createdAt: string;
}

export interface UsageSummary {
  request: number;
  token: number;
  promptToken: number;
  completionToken: number;
  avgMs: number;
  errors: number;
}

export interface UsageDaily {
  tanggal: string;
  token: number;
  request: number;
  errors: number;
}

export interface UsageByModel {
  model: string;
  token: number;
  request: number;
}

export interface AdminLogRow {
  id: string;
  adminEmail: string;
  aksi: string;
  targetType: string;
  targetId: string | null;
  detail: string;
  createdAt: string;
}

export interface AppSettings {
  defaultKuotaHarian: number;
  defaultKuotaBulanan: number;
  batasLampiran: number;
  batasPesanMenit: number;
  pengumuman: string;
  maintenance: boolean;
  domainDaftar: string;
}

export interface AdminModel {
  id: string;
  label: string;
  owner: string;
  contextWindow: number;
  maxOutput: number;
  vision: boolean;
  tools: boolean;
  reasoning: boolean;
  note: string;
  aktif: boolean;
  urutan: number;
  biayaBobot: number;
}

export interface WhitelistRow {
  email: string;
  role: UserRole;
  catatan: string;
  createdAt: string;
}
