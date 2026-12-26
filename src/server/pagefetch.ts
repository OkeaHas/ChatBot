// Ambil konten halaman web (judul, deskripsi meta, teks utama) untuk konteks web search.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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

export async function fetchPage(url: string): Promise<PageContent> {
  const res = await fetch(url, {
    headers: { "user-agent": UA, "accept-language": "id-ID,id;q=0.9,en;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("text/html") && !type.includes("text/plain")) {
    throw new Error("Bukan halaman teks/HTML.");
  }
  const html = await res.text();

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
