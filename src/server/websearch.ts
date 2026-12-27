import { searchYouTube } from "./youtubesearch";

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  // true = URL asli tidak bisa di-resolve (mis. link redirect grounding Google) → sitasi pakai judul saja.
  unresolved?: boolean;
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

function isGroundingRedirect(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "vertexaisearch.cloud.google.com" || host.endsWith(".vertexaisearch.cloud.google.com");
  } catch {
    return false;
  }
}

// Link grounding Gemini berbentuk redirect; ikuti Location-nya ke URL asli.
async function resolveRedirectUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      redirect: "manual",
      headers: { "user-agent": UA },
      signal: AbortSignal.timeout(6_000),
    });
    try {
      await res.body?.cancel();
    } catch {
      // abaikan
    }
    const loc = res.headers.get("location");
    if (!loc) return null;
    const target = new URL(loc, url).toString();
    if (!target.startsWith("http")) return null;
    if (isGroundingRedirect(target)) return null;
    return target;
  } catch {
    return null;
  }
}

// Lewat gateway DSC (9router VPS): POST {gatewayBase}/search -> 9router /v1/search.
// Urutan provider default: antigravity -> tavily (bisa diubah lewat env SEARCH_PROVIDERS).
async function searchGateway(query: string, limit: number, searchProvider: string): Promise<SearchResult[]> {
  const { gatewayPostJson } = await import("./router");
  const res = await gatewayPostJson(
    "/search",
    { provider: searchProvider, query, max_results: limit },
    12_000,
  );
  if (res.status === 404 || res.status === 405) return [];
  if (res.status < 200 || res.status >= 300) {
    const j = res.json as { error?: { message?: string } | string } | null;
    const msg = typeof j?.error === "string" ? j.error : j?.error?.message ?? `gateway ${res.status}`;
    throw new Error(`gateway search: ${msg.slice(0, 160)}`);
  }
  const raw = res.json as
    | {
        results?: {
          title?: string;
          url?: string;
          link?: string;
          snippet?: string;
          content?: string;
          description?: string;
        }[];
      }
    | { title?: string; url?: string; snippet?: string }[]
    | null;
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.results) ? raw.results : [];
  const mapped = list
    .map((r) => ({
      title: String(r.title ?? "").trim(),
      url: String(r.url ?? ("link" in r ? r.link : "") ?? "").trim(),
      snippet: String(
        r.snippet ?? ("content" in r ? r.content : "") ?? ("description" in r ? r.description : "") ?? "",
      ).trim(),
    }))
    .filter((r) => r.title || r.url)
    .slice(0, limit);

  // Resolve link redirect grounding ke URL asli; kalau gagal, pakai judul (domain) saja.
  return Promise.all(
    mapped.map(async (r) => {
      if (r.url && isGroundingRedirect(r.url)) {
        const real = await resolveRedirectUrl(r.url);
        if (real) return { ...r, url: real };
        let host = "";
        try {
          host = new URL(r.url).hostname;
        } catch {
          host = "";
        }
        return { ...r, url: "", title: r.title || host || "sumber", unresolved: true };
      }
      if (!r.url) {
        return { ...r, url: "", title: r.title || "sumber", unresolved: true };
      }
      return r;
    }),
  );
}

function queryTokens(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
}

// Saring hasil ensiklopedia yang cuma "kebetulan" muncul: minimal satu kata kunci ada di judul/ringkasan.
function relevantToQuery(text: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const hay = text.toLowerCase();
  return tokens.some((t) => hay.includes(t));
}

async function searchTavily(query: string, limit: number, signal: AbortSignal): Promise<SearchResult[]> {
  const key = (process.env.TAVILY_API_KEY ?? "").trim();
  if (!key) return [];
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: key, query, max_results: limit }),
    signal,
  });
  if (!res.ok) throw new Error(`tavily ${res.status}`);
  const data = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
  return (data.results ?? [])
    .filter((r) => r.title && r.url)
    .map((r) => ({ title: String(r.title), url: String(r.url), snippet: String(r.content ?? "") }));
}

async function searchBrave(query: string, limit: number, signal: AbortSignal): Promise<SearchResult[]> {
  const key = (process.env.BRAVE_API_KEY ?? "").trim();
  if (!key) return [];
  const res = await fetch(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`,
    { headers: { accept: "application/json", "X-Subscription-Token": key }, signal },
  );
  if (!res.ok) throw new Error(`brave ${res.status}`);
  const data = (await res.json()) as {
    web?: { results?: { title?: string; url?: string; description?: string }[] };
  };
  return (data.web?.results ?? [])
    .filter((r) => r.title && r.url)
    .map((r) => ({ title: String(r.title), url: String(r.url), snippet: stripTags(String(r.description ?? "")) }));
}

async function searchSerper(query: string, limit: number, signal: AbortSignal): Promise<SearchResult[]> {
  const key = (process.env.SERPER_API_KEY ?? "").trim();
  if (!key) return [];
  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": key },
    body: JSON.stringify({ q: query, num: limit }),
    signal,
  });
  if (!res.ok) throw new Error(`serper ${res.status}`);
  const data = (await res.json()) as { organic?: { title?: string; link?: string; snippet?: string }[] };
  return (data.organic ?? [])
    .filter((r) => r.title && r.link)
    .map((r) => ({ title: String(r.title), url: String(r.link), snippet: String(r.snippet ?? "") }));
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
  const tokens = queryTokens(query);
  return (data.query?.search ?? [])
    .filter((r) => r.title)
    .map((r) => ({
      title: String(r.title),
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(r.title).replace(/ /g, "_"))}`,
      snippet: stripTags(String(r.snippet ?? "")),
    }))
    .filter((r) => relevantToQuery(`${r.title} ${r.snippet}`, tokens));
}

export async function webSearch(query: string, limit = 5): Promise<SearchOutcome> {
  const q = query.trim().slice(0, 300);
  if (!q) return { results: [], provider: "none" };

  const providers: { name: string; run: (signal: AbortSignal) => Promise<SearchResult[]> }[] = [];
  if (/youtube|youtu\.be|youtuber|channel|kanal/i.test(q)) {
    providers.push({ name: "youtube", run: () => searchYouTube(q, limit) });
  }
  if (process.env.AI_BASE_URL && process.env.AI_API_KEY) {
    const gatewayProviders = (process.env.SEARCH_PROVIDERS ?? "antigravity,tavily")
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    for (const sp of gatewayProviders) {
      providers.push({
        name: `gateway:${sp}`,
        run: () => searchGateway(q, limit, sp),
      });
    }
  }
  if (process.env.TAVILY_API_KEY) providers.push({ name: "tavily", run: (s) => searchTavily(q, limit, s) });
  if (process.env.BRAVE_API_KEY) providers.push({ name: "brave", run: (s) => searchBrave(q, limit, s) });
  if (process.env.SERPER_API_KEY) providers.push({ name: "serper", run: (s) => searchSerper(q, limit, s) });
  if (process.env.SEARXNG_URL) {
    providers.push({ name: "searxng", run: (s) => searchSearxng(q, limit, s) });
  }
  providers.push({ name: "duckduckgo", run: (s) => searchDuckDuckGo(q, limit, s) });
  providers.push({ name: "wikipedia-id", run: (s) => searchWikipedia(q, limit, s, "id") });
  providers.push({ name: "wikipedia-en", run: (s) => searchWikipedia(q, limit, s, "en") });

  const errors: string[] = [];
  let anyResponded = false;
  for (const p of providers) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const results = await p.run(signal);
      anyResponded = true;
      if (results.length > 0) return { results: results.slice(0, limit), provider: p.name };
    } catch (err) {
      errors.push(`${p.name}: ${err instanceof Error ? err.message : "gagal"}`);
    }
  }
  return {
    results: [],
    provider: "none",
    error: anyResponded
      ? "Pencarian web tidak menemukan hasil yang relevan."
      : errors.length > 0
        ? "Pencarian web gagal dihubungi."
        : "Tidak ada hasil pencarian.",
  };
}

// Susun query pencarian mandiri dari riwayat percakapan: "harga nya mulai dari berapa?"
// setelah membahas NexusCloud → "harga hosting Minecraft NexusCloud".
export async function rewriteSearchQuery(
  model: string,
  history: { role: string; content: string }[],
  question: string,
): Promise<string> {
  const context = history
    .slice(-6)
    .map(
      (m) =>
        `${m.role === "user" ? "Pengguna" : "Asisten"}: ${m.content.replace(/\s+/g, " ").slice(0, 400)}`,
    )
    .join("\n");
  try {
    const { completeText } = await import("./router");
    const raw = await completeText({
      model,
      temperature: 0,
      signal: AbortSignal.timeout(10_000),
      messages: [
        {
          role: "system",
          content:
            "Kamu penyusun query pencarian web. Dari percakapan dan pertanyaan terakhir, tulis SATU query pencarian yang spesifik dan mandiri " +
            "(ganti kata ganti seperti 'nya', 'ini', 'itu' dengan nama topik nyata yang sedang dibahas). " +
            "Balas HANYA query-nya, tanpa tanda kutip, maksimal 12 kata.",
        },
        {
          role: "user",
          content: `Percakapan:\n${context || "(baru)"}\n\nPertanyaan terakhir: ${question}`,
        },
      ],
    });
    const line = raw.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
    return line.replace(/^["'`]+|["'`]+$/g, "").slice(0, 200).trim();
  } catch {
    return "";
  }
}

// Blok konteks siap tempel ke system prompt, dengan nomor sitasi.
export function formatSearchContext(query: string, results: SearchResult[]): string {
  const lines = results.map((r, i) => {
    const snippet = r.snippet.slice(0, 400);
    const head = r.url ? `[${i + 1}] ${r.title}\n${r.url}` : `[${i + 1}] ${r.title}`;
    return snippet ? `${head}\n${snippet}` : head;
  });
  return [
    `Hasil pencarian web terbaru untuk query "${query}":`,
    ...lines,
    "",
    "Gunakan hasil di atas kalau relevan. Kutip sumbernya dengan nomor sitasi seperti [1]; kalau ada URL-nya cantumkan URL-nya, kalau tidak ada cukup sebut judul/domainnya saja. Kalau hasil tidak relevan, katakan terus terang dan jawab dari pengetahuanmu.",
  ].join("\n");
}
