import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { adminGuard } from "@/src/server/http";

function listDir(dir: string, prefix = "", depth = 0): string[] {
  const out: string[] = [];
  if (depth > 3) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    out.push(prefix + entry.name + (entry.isDirectory() ? "/" : ""));
    if (entry.isDirectory()) out.push(...listDir(path.join(dir, entry.name), `${prefix}${entry.name}/`, depth + 1));
  }
  return out;
}

export async function GET(request: Request) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;
  void new URL(request.url);

  const root = process.cwd();
  const nextDir = path.join(root, ".next");
  const info: Record<string, unknown> = {};

  try {
    const buildIdPath = path.join(nextDir, "BUILD_ID");
    info.buildId = fs.existsSync(buildIdPath) ? fs.readFileSync(buildIdPath, "utf8").trim() : null;
    info.builtAt = fs.existsSync(buildIdPath)
      ? fs.statSync(buildIdPath).mtime.toISOString()
      : null;

    const manifestPath = path.join(nextDir, "server", "app-paths-manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Record<string, string>;
    info.manifestCount = Object.keys(manifest).length;

    const usageKey = "/api/admin/usage/route";
    info.usageInManifest = usageKey in manifest;
    info.usageManifestFile = manifest[usageKey] ?? null;
    if (manifest[usageKey]) {
      const compiled = path.join(nextDir, "server", manifest[usageKey]);
      info.usageCompiledExists = fs.existsSync(compiled);
      info.usageCompiledSize = fs.existsSync(compiled) ? fs.statSync(compiled).size : null;
    }

    const usageDir = path.join(nextDir, "server", "app", "api", "admin", "usage");
    info.usageDirEntries = fs.existsSync(usageDir) ? listDir(usageDir) : null;
    info.usageSourceExists = fs.existsSync(path.join(root, "app", "api", "admin", "usage", "route.ts"));
    info.manifestKeys = Object.keys(manifest).sort();

    const adminApiDir = path.join(root, "app", "api", "admin");
    info.adminApiDirEntries = fs.existsSync(adminApiDir)
      ? fs.readdirSync(adminApiDir, { withFileTypes: true }).map((e) => `${e.name}${e.isDirectory() ? "/" : ""}`)
      : null;
    try {
      const st = fs.lstatSync(path.join(adminApiDir, "usage"));
      info.usageSourceStat = { isDir: st.isDirectory(), isFile: st.isFile(), size: st.size };
    } catch {
      info.usageSourceStat = null;
    }
    const found: string[] = [];
    const scan = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) scan(full);
        else if (e.name.startsWith("route.")) found.push(path.relative(path.join(root, "app"), full).split(path.sep).join("/"));
      }
    };
    scan(path.join(root, "app", "api"));
    info.apiSourceFiles = found.sort();

    try {
      const head = fs.readFileSync(path.join(root, ".git", "HEAD"), "utf8").trim();
      info.gitHead = head.startsWith("ref: ")
        ? fs.readFileSync(path.join(root, ".git", head.slice(5)), "utf8").trim()
        : head;
    } catch {
      info.gitHead = null;
    }

    const broken: string[] = [];
    for (const [route, file] of Object.entries(manifest)) {
      if (!route.startsWith("/api/")) continue;
      if (!fs.existsSync(path.join(nextDir, "server", file))) broken.push(route);
    }
    info.brokenRoutes = broken;
  } catch (err) {
    info.error = err instanceof Error ? err.message : String(err);
  }

  return NextResponse.json(info);
}
