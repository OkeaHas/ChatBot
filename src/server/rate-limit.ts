// Rate limit sederhana per anggota (sliding window 60 detik, in-memory proses).
// Cukup untuk satu proses Node; reset saat server restart.
const buckets = new Map<number, number[]>();

export function checkRateLimit(
  userId: number,
  limitPerMinute: number,
): { ok: boolean; retryAfter: number } {
  if (limitPerMinute <= 0) return { ok: true, retryAfter: 0 };

  const now = Date.now();
  const recent = (buckets.get(userId) ?? []).filter((t) => now - t < 60_000);

  if (recent.length >= limitPerMinute) {
    buckets.set(userId, recent);
    const waitMs = 60_000 - (now - recent[0]);
    return { ok: false, retryAfter: Math.max(1, Math.ceil(waitMs / 1000)) };
  }

  recent.push(now);
  if (buckets.size > 10_000) buckets.clear();
  buckets.set(userId, recent);
  return { ok: true, retryAfter: 0 };
}
