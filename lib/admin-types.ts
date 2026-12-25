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
