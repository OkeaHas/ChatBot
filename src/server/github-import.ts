// Impor repositori GitHub publik sebagai dokumen RAG (baca file teks via API publik).

const UA = "dsc-chatbot";
const MAX_FILES = 80;
const MAX_FILE_BYTES = 60_000;
const MAX_TOTAL_CHARS = 200_000;

const TEXT_EXT = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "md", "mdx", "txt", "py", "go", "rs", "java", "kt",
  "c", "h", "cpp", "hpp", "cs", "php", "rb", "swift", "dart", "lua", "sh", "bash", "zsh", "sql",
  "html", "htm", "css", "scss", "sass", "less", "vue", "svelte", "astro", "yml", "yaml", "toml",
  "xml", "ini", "cfg", "conf", "env.example", "gitignore", "dockerfile", "makefile", "gradle",
]);

const SKIP_DIRS = [
  "node_modules/", ".git/", "dist/", "build/", ".next/", "vendor/", "coverage/", ".venv/", "venv/",
  "__pycache__/", ".idea/", ".vscode/", "target/", "bin/", "obj/",
];

const SKIP_FILES = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "composer.lock", "cargo.lock",
  "poetry.lock", "gemfile.lock",
]);

export interface RepoSource {
  owner: string;
  repo: string;
  branch?: string;
}

export function parseRepoUrl(input: string): RepoSource | null {
  const raw = input.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  if (!raw) return null;
  const candidates = [raw.startsWith("http") ? raw : `https://github.com/${raw.replace(/^github\.com\//i, "")}`];
  for (const c of candidates) {
    try {
      const u = new URL(c);
      if (!/(^|\.)github\.com$/i.test(u.hostname)) continue;
      const parts = u.pathname.split("/").filter(Boolean);
      if (parts.length < 2) continue;
      const owner = parts[0];
      const repo = parts[1];
      let branch: string | undefined;
      const treeIdx = parts.indexOf("tree");
      if (treeIdx > 0 && parts[treeIdx + 1]) branch = decodeURIComponent(parts[treeIdx + 1]);
      return { owner, repo, branch };
    } catch {
      // coba format berikutnya
    }
  }
  return null;
}

function extOf(path: string): string {
  const base = (path.split("/").pop() ?? "").toLowerCase();
  if (base === "dockerfile") return "dockerfile";
  if (base === "makefile") return "makefile";
  if (base === ".gitignore") return "gitignore";
  if (["readme", "license", "licence", "changelog", "authors", "contributing", "notice", "todo"].includes(base)) {
    return "txt";
  }
  const i = base.lastIndexOf(".");
  return i >= 0 ? base.slice(i + 1).toLowerCase() : "";
}

function isWantedFile(path: string, size: number): boolean {
  if (size <= 0 || size > MAX_FILE_BYTES) return false;
  const lower = path.toLowerCase();
  if (SKIP_DIRS.some((d) => lower.startsWith(d) || lower.includes(`/${d}`))) return false;
  const base = lower.split("/").pop() ?? "";
  if (SKIP_FILES.has(base)) return false;
  if (base.endsWith(".min.js") || base.endsWith(".min.css") || base.endsWith(".map")) return false;
  if (/\.(png|jpe?g|gif|webp|svg|ico|pdf|zip|gz|tar|mp4|mp3|wav|woff2?|ttf|eot|so|dll|exe|bin|jar)$/i.test(base)) return false;
  return TEXT_EXT.has(extOf(path));
}

async function ghJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { "user-agent": UA, accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 404) throw new Error("Repositori tidak ditemukan atau tidak publik.");
  if (res.status === 403 || res.status === 429) {
    throw new Error("Batas permintaan GitHub API habis. Coba lagi beberapa menit lagi.");
  }
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  return (await res.json()) as T;
}

interface RepoMeta {
  full_name?: string;
  default_branch?: string;
  private?: boolean;
  description?: string | null;
}

interface TreeResponse {
  tree?: { path?: string; type?: string; size?: number }[];
  truncated?: boolean;
}

export interface ImportedRepo {
  nama: string;
  branch: string;
  files: string[];
  text: string;
}

export async function fetchPublicRepo(source: RepoSource): Promise<ImportedRepo> {
  const meta = await ghJson<RepoMeta>(`https://api.github.com/repos/${source.owner}/${source.repo}`);
  if (meta.private) throw new Error("Repositori ini privat. Hanya repo publik yang bisa dibaca.");
  const branch = source.branch || meta.default_branch || "main";

  const tree = await ghJson<TreeResponse>(
    `https://api.github.com/repos/${source.owner}/${source.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
  );
  const all = (tree.tree ?? []).filter((n) => n.type === "blob" && typeof n.path === "string");
  const picked = all
    .filter((n) => isWantedFile(n.path as string, Number(n.size ?? 0)))
    .sort((a, b) => (a.path as string).localeCompare(b.path as string))
    .slice(0, MAX_FILES);

  if (picked.length === 0) throw new Error("Tidak ada file teks yang bisa dibaca di repo ini.");

  const parts: string[] = [];
  const files: string[] = [];
  let total = 0;
  const header = [
    `Repositori GitHub publik: ${meta.full_name ?? `${source.owner}/${source.repo}`}`,
    `Branch: ${branch}`,
    meta.description ? `Deskripsi: ${meta.description}` : "",
    "",
  ]
    .filter(Boolean)
    .join("\n");
  parts.push(header);
  total += header.length;

  const rawUrl = (path: string) =>
    `https://raw.githubusercontent.com/${source.owner}/${source.repo}/${encodeURIComponent(branch)}/${path
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;

  // Unduh paralel 4 sekaligus (tetap hemat: batas 60 KB/file, total dibatasi MAX_TOTAL_CHARS).
  for (let i = 0; i < picked.length && total < MAX_TOTAL_CHARS; i += 4) {
    const batch = picked.slice(i, i + 4);
    const fetched = await Promise.all(
      batch.map(async (node) => {
        const path = node.path as string;
        try {
          const res = await fetch(rawUrl(path), { headers: { "user-agent": UA }, signal: AbortSignal.timeout(12_000) });
          if (!res.ok) return null;
          const content = await res.text();
          return { path, content };
        } catch {
          return null;
        }
      }),
    );
    for (const item of fetched) {
      if (!item || total >= MAX_TOTAL_CHARS) continue;
      const block = `\n\n### FILE: ${item.path}\n${item.content.slice(0, MAX_FILE_BYTES)}`;
      if (total + block.length > MAX_TOTAL_CHARS) break;
      parts.push(block);
      files.push(item.path);
      total += block.length;
    }
  }

  if (files.length === 0) throw new Error("Gagal mengunduh isi file dari repo ini.");
  return {
    nama: `${source.owner}/${source.repo}`,
    branch,
    files,
    text: parts.join(""),
  };
}
