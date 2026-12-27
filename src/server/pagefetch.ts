// Ambil konten halaman web (judul, deskripsi meta, teks utama) untuk konteks web search.

import dns from "node:dns/promises";
import net from "node:net";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const MAX_HTML_CHARS = 4_000_000;

export interface PageContent {
  url: string;
  title: string;
  description: string;
  text: string;
}

const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;

export function extractUrls(text: string): string[] {
  const found = text.match(URL_RE) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of found) {
    const cleaned = raw.replace(/[)\],.;!?]+$/, "");
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 3) break;
  }
  return out;
}

export function cleanSearchQuery(text: string): string {
  const stripped = text.replace(URL_RE, " ").replace(/\s+/g, " ").trim();
  const words = stripped
    .split(" ")
    .filter((w) => w.length > 0)
    .filter(
      (w) =>
        !/^(tolong|coba|bisa|buatkan|bikinkan|bikin|ringkas|ringkaskan|rangkum|rangkumkan|summary|summarize|jelaskan|carikan|cari|search|please|the|ini|itu|dong|ya|deh|sih|lagi|tentang|about|untuk|of)$/i.test(
          w,
        ),
    );
  const cleaned = words.join(" ").trim();
  const final = cleaned.length >= 2 ? cleaned : stripped;
  if (final.length < 2) return "";
  return final.slice(0, 300);
}

// Halaman YouTube menaruh deskripsi channel penuh di JSON internal; meta description-nya terpotong.
function youtubeEnrichment(html: string, url: string): { description?: string; extras?: string } {
  if (!/(^|\.)youtube\.com$|youtu\.be$/i.test(new URL(url).hostname)) return {};
  const out: { description?: string; extras?: string } = {};
  const desc = html.match(/"description":"((?:\\.|[^"\\])*)"/);
  if (desc?.[1]) {
    try {
      const full = JSON.parse(`"${desc[1]}"`) as string;
      if (full && full.trim().length > 20) out.description = full.trim();
    } catch {
      // biarkan pakai meta description
    }
  }
  const subs = html.match(/"subscriberCountText":\{"accessibility":\{"accessibilityData":\{"label":"([^"]+)"/);
  const vids = html.match(/"videosCountText"\s*:\s*\{[^}]*?"text":"([^"]+)"/);
  const parts: string[] = [];
  if (subs?.[1]) parts.push(`Subscriber: ${subs[1].replace(/"/g, "'")}`);
  if (vids?.[1]) parts.push(`Jumlah video: ${vids[1]}`);
  if (parts.length > 0) out.extras = parts.join(" · ");
  return out;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));
}

function metaContent(html: string, keys: string[]): string {
  for (const key of keys) {
    const re = new RegExp(
      `<meta[^>]+(?:name|property)=["']${key}["'][^>]*content=["']([^"']*)["']`,
      "i",
    );
    const m = html.match(re);
    if (m?.[1]) return decodeEntities(m[1]).trim();
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${key}["']`,
      "i",
    );
    const m2 = html.match(re2);
    if (m2?.[1]) return decodeEntities(m2[1]).trim();
  }
  return "";
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === "::1" || low === "::") return true;
    if (low.startsWith("fc") || low.startsWith("fd") || low.startsWith("fe80") || low.startsWith("ff")) return true;
    const mapped = low.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return false;
  }
  return true;
}

// Cegah SSRF: hanya http/https ke host publik (bukan localhost / IP privat / metadata cloud).
async function assertPublicUrl(url: string): Promise<URL> {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Hanya http/https yang didukung.");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Host internal tidak boleh dibuka.");
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Alamat IP internal tidak boleh dibuka.");
    return u;
  }
  const addrs = await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (addrs.length === 0) throw new Error("Host tidak bisa di-resolve.");
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new Error("Host mengarah ke jaringan internal.");
  }
  return u;
}

export async function fetchPage(url: string): Promise<PageContent> {
  let current = await assertPublicUrl(url);
  let res: Response | null = null;
  for (let hop = 0; hop < 4; hop += 1) {
    res = await fetch(current, {
      headers: { "user-agent": UA, "accept-language": "id-ID,id;q=0.9,en;q=0.8" },
      redirect: "manual",
      signal: AbortSignal.timeout(12_000),
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get("location");
      try {
        await res.body?.cancel();
      } catch {
        // abaikan
      }
      if (!loc) throw new Error("Redirect tanpa tujuan.");
      current = await assertPublicUrl(new URL(loc, current).toString());
      continue;
    }
    break;
  }
  if (!res) throw new Error("Gagal membuka halaman.");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("text/html") && !type.includes("text/plain")) {
    throw new Error("Bukan halaman teks/HTML.");
  }
  const html = (await res.text()).slice(0, MAX_HTML_CHARS);

  const title = decodeEntities((html.match(/<title[^>]*>([^<]*)<\/title>/i) ?? [])[1] ?? "").trim();
  let description = metaContent(html, ["description", "og:description", "twitter:description"]).slice(0, 1200);
  const yt = youtubeEnrichment(html, res.url || url);
  if (yt.description && yt.description.length > description.length) description = yt.description.slice(0, 1200);
  if (yt.extras) description = `${description}\n${yt.extras}`.trim();

  // Buang skrip/gaya dulu baru potong, supaya JS halaman (YouTube dsb) tidak ikut jadi "teks".
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const text = decodeEntities(body).slice(0, 4000);

  return { url: res.url || url, title: title.slice(0, 200), description, text };
}

export function formatPageContext(pages: PageContent[]): string {
  const blocks = pages.map((p, i) => {
    const parts = [`[H${i + 1}] ${p.url}`];
    if (p.title) parts.push(`Judul: ${p.title}`);
    if (p.description) parts.push(`Deskripsi: ${p.description}`);
    const snippet = p.text && p.text !== p.description ? `Teks halaman: ${p.text.slice(0, 2500)}` : "";
    if (snippet) parts.push(snippet);
    return parts.join("\n");
  });
  return [
    "Konten halaman web yang kamu buka langsung (boleh diringkas dan dikutip):",
    ...blocks,
    "",
    "Kalau Ada isi halaman di atas, jawab berdasarkan itu dan sebut URL-nya. Jangan bilang tidak bisa membuka link; isinya sudah diberikan di sini.",
  ].join("\n\n");
}
