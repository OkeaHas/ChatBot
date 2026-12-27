import mysql from "mysql2/promise";

let pool: mysql.Pool | null = null;

export function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT ?? 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      waitForConnections: true,
      connectionLimit: 8,
      namedPlaceholders: false,
      dateStrings: true,
      connectTimeout: 8000,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
    });
  }
  return pool;
}

const TRANSIENT_CODES = new Set([
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "ENOTFOUND",
  "EAI_AGAIN",
  "PROTOCOL_CONNECTION_LOST",
  "PROTOCOL_SEQUENCE_TIMEOUT",
  "ER_CON_COUNT_ERROR",
  "ER_LOCK_DEADLOCK",
]);

export function isTransientDbError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return typeof code === "string" && TRANSIENT_CODES.has(code);
}

// Pesan ramah untuk kegagalan koneksi DB sementara (node DB sedang tidak bisa dihubungi).
export function dbErrorResponse(err: unknown): { status: number; body: { error: string } } | null {
  if (!isTransientDbError(err)) return null;
  return {
    status: 503,
    body: {
      error:
        "Database ChatDSC sedang tidak bisa dihubungi (timeout). Coba lagi beberapa detik lagi.",
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isTransientDbError(err)) throw err;
    await sleep(400);
    return fn();
  }
}

export async function rows<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return runWithRetry(async () => {
    const [result] = await getPool().query(sql, params);
    return result as T[];
  });
}

export async function one<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const list = await rows<T>(sql, params);
  return list[0] ?? null;
}

export async function exec(sql: string, params: unknown[] = []) {
  return runWithRetry(async () => {
    const [result] = await getPool().query(sql, params);
    return result as mysql.ResultSetHeader;
  });
}
