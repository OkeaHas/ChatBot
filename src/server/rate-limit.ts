// Rate limit sederhana (sliding window, in-memory proses).
// Cukup untuk satu proses Node; reset saat server restart.
const buckets = new Map<string, number[]>();

export function checkRateLimit(
  key: string | number,
  limit: number,
  windowMs = 60_000,
): { ok: boolean; retryAfter: number } {
  if (limit <= 0) return { ok: true, retryAfter: 0 };

  const k = String(key);
  const now = Date.now();
  const recent = (buckets.get(k) ?? []).filter((t) => now - t < windowMs);

  if (recent.length >= limit) {
    buckets.set(k, recent);
    const waitMs = windowMs - (now - recent[0]);
    return { ok: false, retryAfter: Math.max(1, Math.ceil(waitMs / 1000)) };
  }

  recent.push(now);
  if (buckets.size > 10_000) buckets.clear();
  buckets.set(k, recent);
  return { ok: true, retryAfter: 0 };
}
