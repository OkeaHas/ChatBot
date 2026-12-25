import { cookies } from "next/headers";
import { exec, one } from "./db";
import { newSessionToken, sha256, ulid } from "./crypto";

export const SESSION_COOKIE = "dschat_session";
const SESSION_DAYS = 30;

export interface SessionUser {
  id: number;
  email: string;
  nama: string;
  role: "admin" | "member";
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return one<SessionUser>(
    `SELECT u.id, u.email, u.nama, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.status = 'aktif'
      LIMIT 1`,
    [sha256(token)],
  );
}

export async function startSession(
  userId: number,
  ip: string | null,
  ua: string | null,
): Promise<void> {
  const token = newSessionToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await exec(
    `INSERT INTO sessions (id, user_id, token_hash, ip, ua, expires_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [
      ulid(),
      userId,
      sha256(token),
      ip?.slice(0, 45) ?? null,
      ua?.slice(0, 255) ?? null,
      expires.toISOString().slice(0, 19).replace("T", " "),
    ],
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.AUTH_URL ?? "").startsWith("https://"),
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await exec(`DELETE FROM sessions WHERE token_hash = ?`, [sha256(token)]);
  }
  store.delete(SESSION_COOKIE);
}
