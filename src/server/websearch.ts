export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface SearchOutcome {
  results: SearchResult[];
  provider: string;
  error?: string;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const TIMEOUT_MS = 6_000;

function stripTags(input: string): string {
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeDdgUrl(href: string): string {
  const withProtocol = href.startsWith("//") ? `https:${href}` : href;
  try {
    const u = new URL(withProtocol);
    const target = u.searchParams.get("uddg");
    if (target) return decodeURIComponent(target);
    return withProtocol;
  } catch {
    return withProtocol;
  }
}

// DuckDuckGo HTML tanpa key. Blokir bot bisa terjadi dari IP数据中心.
export function parseDuckDuckGo(html: string, limit: number): SearchResult[] {
  const out: SearchResult[] = [];
  const re = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null && out.length < limit) {
    const url = decodeDdgUrl(m[1]);
    if (!url.startsWith("http")) continue;
    const tail = html.slice(m.index + m[0].length, m.index + m[0].length + 1600);
    const sn = tail.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
    const title = stripTags(m[2]);
    if (!title || !url) continue;
    out.push({ title, url, snippet: sn ? stripTags(sn[1]) : "" });
  }
  return out;
}

async function searchDuckDuckGo(query: string, limit: number, signal: AbortSignal): Promise<SearchResult[]> {
  const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
    headers: { "user-agent": UA, "accept-language": "id-ID,id;q=0.9,en;q=0.8" },
    signal,
  });
  if (!res.ok) throw new Error(`ddg ${res.status}`);
  const html = await res.text();
  return parseDuckDuckGo(html, limit);
}

async function searchSearxng(query: string, limit: number, signal: AbortSignal): Promise<SearchResult[]> {
  const base = (process.env.SEARXNG_URL ?? "").replace(/\/+$/, "");
  if (!base) return [];
  const res = await fetch(`${base}/search?q=${encodeURIComponent(query)}&format=json`, {
    headers: { "user-agent": UA, accept: "application/json" },
    signal,
  });
  if (!res.ok) throw new Error(`searxng ${res.status}`);
  const data = (await res.json()) as {
    results?: { title?: string; url?: string; content?: string }[];
  };
  return (data.results ?? [])
    .filter((r) => r.title && r.url)
    .slice(0, limit)
    .map((r) => ({ title: String(r.title), url: String(r.url), snippet: String(r.content ?? "") }));
}

async function searchWikipedia(
  query: string,
  limit: number,
  signal: AbortSignal,
  lang = "id",
): Promise<SearchResult[]> {
  const res = await fetch(
    `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&utf8=1&srlimit=${limit}`,
    { headers: { "user-agent": UA, accept: "application/json" }, signal },
  );
  if (!res.ok) throw new Error(`wikipedia ${res.status}`);
  const data = (await res.json()) as {
    query?: { search?: { title?: string; snippet?: string }[] };
  };
  return (data.query?.search ?? [])
    .filter((r) => r.title)
    .map((r) => ({
      title: String(r.title),
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(r.title).replace(/ /g, "_"))}`,
      snippet: stripTags(String(r.snippet ?? "")),
    }));
}

export async function webSearch(query: string, limit = 5): Promise<SearchOutcome> {
  const q = query.trim().slice(0, 300);
  if (!q) return { results: [], provider: "none" };

  const providers: { name: string; run: (signal: AbortSignal) => Promise<SearchResult[]> }[] = [];
  if (process.env.SEARXNG_URL) {
    providers.push({ name: "searxng", run: (s) => searchSearxng(q, limit, s) });
  }
  providers.push({ name: "duckduckgo", run: (s) => searchDuckDuckGo(q, limit, s) });
  providers.push({ name: "wikipedia-id", run: (s) => searchWikipedia(q, limit, s, "id") });
  providers.push({ name: "wikipedia-en", run: (s) => searchWikipedia(q, limit, s, "en") });

  const errors: string[] = [];
  for (const p of providers) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const results = await p.run(signal);
      if (results.length > 0) return { results: results.slice(0, limit), provider: p.name };
    } catch (err) {
      errors.push(`${p.name}: ${err instanceof Error ? err.message : "gagal"}`);
    }
  }
  return {
    results: [],
    provider: "none",
    error: errors.length > 0 ? "Pencarian web gagal dihubungi." : "Tidak ada hasil pencarian.",
  };
}

// Blok konteks siap tempel ke system prompt, dengan nomor sitasi.
export function formatSearchContext(query: string, results: SearchResult[]): string {
  const lines = results.map((r, i) => {
    const snippet = r.snippet.slice(0, 400);
    return `[${i + 1}] ${r.title}\n${r.url}${snippet ? `\n${snippet}` : ""}`;
  });
  return [
    `Hasil pencarian web terbaru untuk query "${query}":`,
    ...lines,
    "",
    "Gunakan hasil di atas kalau relevan. Kutip sumbernya dengan nomor sitasi seperti [1] dan cantumkan URL-nya saat mengutip. Kalau hasil tidak relevan, katakan terus terang dan jawab dari pengetahuanmu.",
  ].join("\n");
}
