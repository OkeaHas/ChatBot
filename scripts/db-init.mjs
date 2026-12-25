// Inisialisasi database: jalankan db/schema.sql, seed model, opsional buat admin.
// Pemakaian: node scripts/db-init.mjs [--admin email password]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, scryptSync } from "node:crypto";
import mysql from "mysql2/promise";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadEnvFile(name) {
  try {
    const raw = readFileSync(join(root, name), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!(m[1] in process.env)) process.env[m[1]] = v;
    }
  } catch {
    // file tidak ada: pakai env yang sudah ada
  }
}
loadEnvFile(".env.local");
loadEnvFile(".env");

function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

const conn = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  multipleStatements: true,
});

const schema = readFileSync(join(root, "db", "schema.sql"), "utf8");
await conn.query(schema);
console.log("schema: ok");

const MODELS = [
  [
    "deepseek-v4.1-flash:free",
    "DeepSeek V4.1 Flash",
    "gateway DSC",
    128000,
    32768,
    0,
    0,
    1,
    "Model gateway DSC, mendukung reasoning",
    1,
  ],
];

for (const m of MODELS) {
  await conn.query(
    `INSERT INTO models (id,label,owner,context_window,max_output,vision,tools,reasoning,note,aktif,urutan)
     VALUES (?,?,?,?,?,?,?,?,?,1,?)
     ON DUPLICATE KEY UPDATE label=VALUES(label), owner=VALUES(owner), context_window=VALUES(context_window),
       max_output=VALUES(max_output), vision=VALUES(vision), tools=VALUES(tools), reasoning=VALUES(reasoning),
       note=VALUES(note), urutan=VALUES(urutan)`,
    [...m.slice(0, 8), m[8], m[9]],
  );
}
console.log(`models: ${MODELS.length} baris di-seed`);

// admin: dari argumen --admin email password, atau env ADMIN_EMAIL/ADMIN_PASSWORD
const args = process.argv.slice(2);
let adminEmail = process.env.ADMIN_EMAIL;
let adminPassword = process.env.ADMIN_PASSWORD;
const ai = args.indexOf("--admin");
if (ai >= 0) {
  adminEmail = args[ai + 1];
  adminPassword = args[ai + 2];
}

if (adminEmail && adminPassword) {
  const email = adminEmail.trim().toLowerCase();
  const hash = hashPassword(adminPassword);
  await conn.query(
    `INSERT INTO users (email, password_hash, nama, role, status)
     VALUES (?, ?, ?, 'admin', 'aktif')
     ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash), role='admin', status='aktif'`,
    [email, hash, email.split("@")[0]],
  );
  await conn.query(`INSERT IGNORE INTO members_email (email, role) VALUES (?, 'admin')`, [email]);
  console.log(`admin: ${email} siap`);
} else {
  console.log("admin: dilewati (pakai --admin email password atau ADMIN_EMAIL/ADMIN_PASSWORD env)");
}

const [tables] = await conn.query("SHOW TABLES");
console.log("tables:", tables.map((r) => Object.values(r)[0]).join(", "));
await conn.end();
