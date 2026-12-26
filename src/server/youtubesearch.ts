import type { SearchResult } from "./websearch";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function unescapeJson(s: string): string {
  try {
    return JSON.parse(`"${s.replace(/"/g, '\\"').replace(/\\"/g, '\\"')}"`) as string;
  } catch {
    return s.replace(/\\u0026/g, "&").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
}

function decodeRuns(block: string, field: string): string {
  const re = new RegExp(`"${field}":\\{"runs":\\[\\{"text":"((?:\\\\.|[^"\\\\])*)"`);
  const m = block.match(re);
  return m?.[1] ? unescapeJson(m[1]) : "";
}

// Cari video channel di YouTube lewat halaman hasil pencarian (tanpa API key).
export async function searchYouTube(query: string, limit = 5): Promise<SearchResult[]> {
  const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, {
    headers: { "user-agent": UA, "accept-language": "id-ID,id;q=0.9,en;q=0.8" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`youtube ${res.status}`);
  const html = await res.text();

  const parts = html.split('"videoRenderer":{"videoId":"');
  const out: SearchResult[] = [];
  for (let i = 1; i < parts.length && out.length < limit; i += 1) {
    const part = parts[i];
    const videoId = part.slice(0, part.indexOf('"'));
    if (!videoId) continue;
    const block = part.slice(0, 3000);
    const title = decodeRuns(block, "title");
    if (!title) continue;
    const channel = decodeRuns(block, "ownerText") || decodeRuns(block, "longBylineText");
    const views = (block.match(/"viewCountText":\{"simpleText":"([^"]+)"/) ?? [])[1] ?? "";
    const published = (block.match(/"publishedTimeText":\{"simpleText":"([^"]+)"/) ?? [])[1] ?? "";
    const snippet = [channel ? `Channel: ${channel}` : "", views, published].filter(Boolean).join(" · ");
    out.push({ title, url: `https://www.youtube.com/watch?v=${videoId}`, snippet });
  }
  return out;
}
